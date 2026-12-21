import OpenAI from "openai";
import { googleCalendar, googleSheets, ServiceAccount } from "./google.ts";
import { Config } from "./config.ts";
import { open, seal } from "./crypto.ts";
import { db } from "./db.ts";
import type { Turn } from "./agent.ts";
import { type Provider, PROVIDERS } from "./providers.ts";

export const TEST_JID = "prueba@panel";
export type Chat = {
  id: number; jid: string; alt_jid: string | null; phone: string; name: string; ai_enabled: boolean; ai_paused_until: Date | null;
  attention: string | null; unread: number; answered_id: number; data: Record<string, string>; updated_at: Date;
};

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const [row] = await db()`select value from gym.settings where key = ${key}`;
  return row?.value as T | undefined;
}
export async function setSetting(key: string, value: unknown) {
  await db()`insert into gym.settings (key, value) values (${key}, ${db().json(value as never)}) on conflict (key) do update set value = excluded.value`;
}
export const getConfig = async () => Config.parse((await getSetting("config")) ?? {});

export type SecretKey = Provider | "google";
export async function getSecret(key: SecretKey) {
  const [row] = await db()`select value from gym.secrets where key = ${key}`;
  return row ? open(row.value) : undefined;
}
export async function setSecret(key: SecretKey, value: string) {
  if (!value) { await db()`delete from gym.secrets where key = ${key}`; return; }
  await db()`insert into gym.secrets (key, value) values (${key}, ${seal(value)}) on conflict (key) do update set value = excluded.value`;
}

export const aiClient = (provider: Provider, apiKey: string, timeout = 90_000) =>
  new OpenAI({ apiKey, baseURL: PROVIDERS[provider].baseURL ?? "https://api.openai.com/v1", timeout, maxRetries: 1 });
export async function getAI(cfg: Config) {
  const { provider } = cfg.assistant;
  const apiKey = await getSecret(provider);
  if (!apiKey) throw new Error(`Falta la clave de ${PROVIDERS[provider].name} (Conexiones)`);
  return aiClient(provider, apiKey);
}
export async function getServiceAccount() {
  const raw = await getSecret("google");
  return raw ? ServiceAccount.parse(JSON.parse(raw)) : null;
}
export async function getGoogle(cfg: Config) {
  const sa = await getServiceAccount();
  return {
    calendar: sa && cfg.google.calendarId ? googleCalendar(sa, cfg.google.calendarId, cfg.gym.timezone) : null,
    sheets: sa && cfg.google.spreadsheetId ? googleSheets(sa, cfg.google.spreadsheetId) : null,
  };
}

/** Busca el chat por cualquiera de sus dos identificadores (número o LID) y lo crea si no existe. */
export async function upsertChat(c: { jid: string; alt?: string | null; phone?: string; name?: string }): Promise<Chat> {
  const sql = db();
  const ids = [c.jid, ...(c.alt ? [c.alt] : [])];
  const [found] = await sql<Chat[]>`
    update gym.chats set
      alt_jid = coalesce(alt_jid, ${ids.length > 1 ? sql`case when jid = ${c.jid} then ${c.alt!} else ${c.jid} end` : null}),
      phone = coalesce(nullif(${c.phone ?? ""}, ''), phone), name = coalesce(nullif(${c.name ?? ""}, ''), name)
    where id = (select id from gym.chats where jid in ${sql(ids)} or alt_jid in ${sql(ids)} order by id limit 1)
    returning *`;
  if (found) return found;
  const [created] = await sql<Chat[]>`
    insert into gym.chats (jid, alt_jid, phone, name) values (${c.jid}, ${c.alt ?? null}, ${c.phone ?? ""}, ${c.name ?? ""})
    on conflict (jid) do update set updated_at = now() returning *`;
  return created!;
}

/** Devuelve false si el mensaje ya estaba guardado. */
export async function addCustomerMessage(chatId: number, waId: string | null, text: string, at: Date) {
  const sql = db();
  const [m] = await sql`
    insert into gym.messages (chat_id, wa_id, role, text, status, created_at) values (${chatId}, ${waId}, 'customer', ${text}, 'received', ${at})
    on conflict (wa_id) do nothing returning id`;
  if (m) await sql`update gym.chats set unread = unread + 1, updated_at = now() where id = ${chatId}`;
  return !!m;
}

/** Una persona respondió: la IA se calla un rato y lo anterior queda como atendido. */
export async function staffTookOver(chatId: number, pauseMinutes: number) {
  await db()`update gym.chats set ai_paused_until = now() + make_interval(mins => ${pauseMinutes}::int), attention = null, unread = 0, updated_at = now(),
    answered_id = coalesce((select max(id) from gym.messages where chat_id = ${chatId}), 0) where id = ${chatId}`;
}

/** Últimos mensajes, dejando al final los que aún no se han contestado (pudieron llegar mientras la IA escribía). */
export async function history(chatId: number, answeredId: number, upTo: number): Promise<Turn[]> {
  const rows = await db()<(Turn & { id: number })[]>`
    select id, role, text from gym.messages where chat_id = ${chatId} and (role <> 'customer' or id <= ${upTo}) and status <> 'failed' order by id desc limit 30`;
  const isNew = (r: Turn & { id: number }) => r.role === "customer" && r.id > answeredId;
  const ordered = rows.reverse();
  return [...ordered.filter((r) => !isNew(r)), ...ordered.filter(isNew)].map((r) => ({ role: r.role, text: r.text.slice(0, 4000) }));
}

export const saveChatData = async (chatId: number, data: Record<string, string>) => {
  await db()`update gym.chats set data = ${db().json(data)} where id = ${chatId}`;
};
