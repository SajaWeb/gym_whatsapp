import { runAgent } from "../lib/agent.ts";
import { db } from "../lib/db.ts";
import { type Chat, getConfig, getGoogle, getOpenAI, history, saveChatData, TEST_JID } from "../lib/store.ts";

/** No se contesta lo que llegó hace más de esto (p. ej. tras una desconexión). */
const MAX_AGE_MINUTES = 10;
const MAX_REPLIES_PER_HOUR = 30;

export type Send = (jid: string, text: string, waId: string) => Promise<void>;
export type Deps = { send: Send; newId: () => string; typing?: (jid: string) => Promise<void>; openai?: typeof getOpenAI; google?: typeof getGoogle };

const aiAllowed = () => db()`ai_enabled and (ai_paused_until is null or ai_paused_until < now())`;

/** Chats con mensajes sin contestar, cuando el cliente ya dejó de escribir. */
export async function answerPending(deps: Deps) {
  const cfg = await getConfig();
  if (!cfg.assistant.enabled) return;
  const due = await db()<(Chat & { last_id: number })[]>`
    select c.*, m.last_id from gym.chats c join (
      select chat_id, max(id)::int as last_id, max(created_at) as last_at from gym.messages
      where role = 'customer' and created_at > now() - make_interval(mins => ${MAX_AGE_MINUTES}::int) group by chat_id
    ) m on m.chat_id = c.id
    where m.last_id > c.answered_id and m.last_at < now() - make_interval(secs => ${cfg.assistant.waitSeconds}::int)
      and c.jid <> ${TEST_JID} and ${aiAllowed()}
    order by m.last_at limit 5`;
  await Promise.all(due.map((chat) => answer(chat, chat.last_id, cfg, deps)));
}

async function escalate(chatId: number, reason: string) {
  await db()`update gym.chats set ai_enabled = false, attention = ${reason.slice(0, 300)}, updated_at = now() where id = ${chatId}`;
}

async function answer(chat: Chat, lastId: number, cfg: Awaited<ReturnType<typeof getConfig>>, deps: Deps) {
  const sql = db();
  try {
    const [{ n }] = await sql`select count(*)::int as n from gym.messages where chat_id = ${chat.id} and role = 'ai' and created_at > now() - interval '1 hour'` as unknown as [{ n: number }];
    if (n >= MAX_REPLIES_PER_HOUR) return await escalate(chat.id, "Demasiadas respuestas automáticas en una hora");
    await deps.typing?.(chat.jid).catch(() => {});
    const [openai, google] = await Promise.all([(deps.openai ?? getOpenAI)(), (deps.google ?? getGoogle)(cfg)]);
    const result = await runAgent({
      openai, cfg, ...google,
      chat: { key: String(chat.id), phone: chat.phone, data: chat.data },
      history: await history(chat.id, chat.answered_id, lastId),
      saveData: (d) => saveChatData(chat.id, d),
    });
    // Si alguien del equipo tomó el chat mientras tanto, no se envía nada.
    const waId = deps.newId();
    const [msg] = await sql`
      with free as (update gym.chats set answered_id = ${lastId}, updated_at = now() where id = ${chat.id} and ${aiAllowed()} returning id)
      insert into gym.messages (chat_id, wa_id, role, text, status) select id, ${waId}, 'ai', ${result.text}, 'sending' from free returning id`;
    if (result.handoff) await escalate(chat.id, result.handoff);
    if (msg) await deliver(msg.id, chat.jid, result.text, waId, deps.send);
  } catch (e) {
    console.error(`[ia] chat ${chat.id}:`, (e as Error).message);
    await escalate(chat.id, `La IA no pudo responder: ${(e as Error).message}`);
  }
}

async function deliver(id: number, jid: string, text: string, waId: string, send: Send) {
  try {
    await send(jid, text, waId);
    await db()`update gym.messages set status = 'sent' where id = ${id}`;
  } catch (e) {
    await db()`update gym.messages set status = 'failed' where id = ${id}`;
    throw new Error(`no se pudo enviar por WhatsApp: ${(e as Error).message}`);
  }
}

/** Envía lo que el equipo escribió en el panel. */
export async function sendOutbox(deps: Deps) {
  const rows = await db()<{ id: number; jid: string; text: string }[]>`
    select m.id, c.jid, m.text from gym.messages m join gym.chats c on c.id = m.chat_id where m.status = 'pending' order by m.id limit 20`;
  for (const m of rows) {
    const waId = deps.newId();
    await db()`update gym.messages set status = 'sending', wa_id = ${waId} where id = ${m.id}`;
    await deliver(m.id, m.jid, m.text, waId, deps.send).catch((e) => console.error("[envío]", e.message));
  }
}
