import OpenAI from "openai";
import { z } from "zod";
import { runAgent } from "../../../lib/agent.ts";
import { api, body, UserError } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { addCustomerMessage, getConfig, getGoogle, getOpenAI, getSecret, history, saveChatData, setSetting, TEST_JID, upsertChat } from "../../../lib/store.ts";
import { testCalendar } from "../../../lib/test-calendar.ts";

export const maxDuration = 120;

const view = async (chatId: number) => ({
  messages: await db()`select id, role, text from gym.messages where chat_id = ${chatId} order by id desc limit 60`.then((r) => [...r].reverse()),
  chat: (await db()`select data, phone, attention from gym.chats where id = ${chatId}`)[0],
});
export const GET = api(async () => view((await upsertChat({ jid: TEST_JID, name: "Prueba" })).id));

export const POST = api(async (req) => {
  const { text, phone } = await body(req, z.object({ text: z.string().trim().min(1).max(2000), phone: z.string().max(30).default("") }));
  if (!(await getSecret("openai"))) throw new UserError("Primero agrega la clave de OpenAI en Conexiones");
  const chat = await upsertChat({ jid: TEST_JID, name: "Prueba" });
  await db()`update gym.chats set phone = ${phone.replace(/\D/g, "")} where id = ${chat.id}`;
  await addCustomerMessage(chat.id, null, text, new Date());
  const cfg = await getConfig();
  const google = await getGoogle(cfg);
  try {
    const r = await runAgent({
      openai: await getOpenAI(), cfg, sheets: google.sheets, calendar: testCalendar(google.calendar),
      chat: { key: String(chat.id), phone: phone.replace(/\D/g, ""), data: chat.data },
      history: await history(chat.id, 2 ** 31 - 1, 2 ** 31 - 1),
      saveData: (d) => saveChatData(chat.id, d),
    });
    await db()`insert into gym.messages (chat_id, role, text, status) values (${chat.id}, 'ai', ${r.text}, 'sent')`;
    await db()`update gym.chats set attention = ${r.handoff} where id = ${chat.id}`;
  } catch (e) {
    if (e instanceof OpenAI.APIError) throw new UserError(`OpenAI: ${e.message}`, 502);
    throw e;
  }
  return view(chat.id);
});
export const DELETE = api(async () => {
  await db()`delete from gym.chats where jid = ${TEST_JID}`;
  await setSetting("test_appointments", []);
});
