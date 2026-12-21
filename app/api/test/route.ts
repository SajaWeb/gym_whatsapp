import OpenAI from "openai";
import { z } from "zod";
import { runAgent } from "../../../lib/agent.ts";
import { api, body, UserError } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { addCustomerMessage, getConfig, getGoogle, getAI, getSecret, history, saveChatData, setSetting, TEST_JID, upsertChat } from "../../../lib/store.ts";
import { PROVIDERS } from "../../../lib/providers.ts";
import { testCalendar } from "../../../lib/test-calendar.ts";

export const maxDuration = 300;

const view = async (chatId: number) => ({
  messages: await db()`select id, role, text from gym.messages where chat_id = ${chatId} order by id desc limit 60`.then((r) => [...r].reverse()),
  chat: (await db()`select data, phone, attention from gym.chats where id = ${chatId}`)[0],
});
export const GET = api(async () => view((await upsertChat({ jid: TEST_JID, name: "Prueba" })).id));

export const POST = api(async (req) => {
  const { text, phone } = await body(req, z.object({ text: z.string().trim().min(1).max(2000), phone: z.string().max(30).default("") }));
  const cfg = await getConfig();
  const ai = PROVIDERS[cfg.assistant.provider].name;
  if (!(await getSecret(cfg.assistant.provider))) throw new UserError(`Primero agrega la clave de ${ai} en Conexiones`);
  const chat = await upsertChat({ jid: TEST_JID, name: "Prueba" });
  await db()`update gym.chats set phone = ${phone.replace(/\D/g, "")} where id = ${chat.id}`;
  await addCustomerMessage(chat.id, null, text, new Date());
  const google = await getGoogle(cfg);
  try {
    const r = await runAgent({
      openai: await getAI(cfg), cfg, sheets: google.sheets, calendar: testCalendar(google.calendar),
      chat: { key: String(chat.id), phone: phone.replace(/\D/g, ""), data: chat.data },
      history: await history(chat.id, 2 ** 31 - 1, 2 ** 31 - 1),
      saveData: (d) => saveChatData(chat.id, d),
    });
    await db()`insert into gym.messages (chat_id, role, text, status) values (${chat.id}, 'ai', ${r.text}, 'sent')`;
    await db()`update gym.chats set attention = ${r.handoff} where id = ${chat.id}`;
  } catch (e) {
    if (e instanceof OpenAI.APIError) throw new UserError(`${ai}: ${e.message}`, 502);
    throw e;
  }
  return view(chat.id);
});
export const DELETE = api(async () => {
  await db()`delete from gym.chats where jid = ${TEST_JID}`;
  await setSetting("test_appointments", []);
});
