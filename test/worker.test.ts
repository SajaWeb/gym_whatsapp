import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { db, migrate } from "../lib/db.ts";
import { addCustomerMessage, getSecret, setSecret, setSetting, staffTookOver, upsertChat } from "../lib/store.ts";
import { beat } from "../worker/beat.ts";
import { answerPending, sendOutbox } from "../worker/responder.ts";
import { textOf } from "../worker/whatsapp.ts";

let server: PGLiteSocketServer, pg: PGlite;
before(async () => {
  process.env.APP_SECRET = "y".repeat(32);
  pg = await PGlite.create();
  server = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  process.env.DATABASE_URL = `postgres://postgres@${server.getServerConn()}/postgres`;
  await migrate(); await migrate();
});
after(async () => { await db().end(); await server.stop(); await pg.close(); });

let sent: string[], prompts: any[], n = 0, onCall: () => Promise<void>, fail = false;
const deps = {
  send: async (jid: string, text: string) => { if (fail) throw new Error("sin conexión"); sent.push(`${jid}:${text}`); },
  newId: () => `ID${++n}`,
  openai: async () => ({ responses: { create: async (b: any) => { prompts.push(b.input); await onCall(); return { status: "completed", output_text: `r${prompts.length}`, output: [] }; } } }) as any,
  google: async () => ({ calendar: null, sheets: null }),
};
const ago = (s: number) => new Date(Date.now() - s * 1000);
const chatRow = async (id: number) => (await db()`select * from gym.chats where id = ${id}`)[0]!;
beforeEach(async () => {
  sent = []; prompts = []; fail = false; onCall = async () => {};
  await db()`delete from gym.chats`;
  await setSetting("config", { assistant: { enabled: true, waitSeconds: 5 } });
});

test("agrupa mensajes, contesta una vez y espera a que dejen de escribir", async () => {
  const c = await upsertChat({ jid: "1@lid", alt: "57300@s.whatsapp.net", phone: "57300" });
  await addCustomerMessage(c.id, "a", "hola", ago(20));
  assert.equal(await addCustomerMessage(c.id, "a", "hola", ago(20)), false);
  await addCustomerMessage(c.id, "b", "precio?", ago(1));
  await answerPending(deps); assert.equal(sent.length, 0);
  await db()`update gym.messages set created_at = ${ago(8)} where wa_id = 'b'`;
  await answerPending(deps); await answerPending(deps);
  assert.deepEqual(sent, ["1@lid:r1"]);
});
test("reconoce al mismo cliente por número o por LID", async () => {
  const a = await upsertChat({ jid: "57300@s.whatsapp.net", phone: "57300", name: "Ana" });
  const b = await upsertChat({ jid: "9@lid", alt: "57300@s.whatsapp.net" });
  const c = await upsertChat({ jid: "9@lid" });
  assert.deepEqual([b.id, c.id, c.name, c.phone], [a.id, a.id, "Ana", "57300"]);
});
test("lo que llega mientras la IA escribe se contesta después, en orden", async () => {
  const c = await upsertChat({ jid: "1@lid" });
  await addCustomerMessage(c.id, "a", "uno", ago(20));
  onCall = async () => { if (prompts.length === 1) await addCustomerMessage(c.id, "b", "dos", ago(10)); };
  await answerPending(deps); await answerPending(deps);
  assert.deepEqual(sent, ["1@lid:r1", "1@lid:r2"]);
  assert.deepEqual(prompts[1].slice(0, 3).map((x: any) => x.content), ["uno", "r1", "dos"]);
});
test("no envía si el equipo tomó el chat mientras tanto", async () => {
  const c = await upsertChat({ jid: "1@lid" });
  await addCustomerMessage(c.id, "a", "uno", ago(20));
  onCall = () => staffTookOver(c.id, 60);
  await answerPending(deps); await answerPending(deps);
  assert.equal(sent.length, 0); assert.equal(prompts.length, 1);
});
test("ignora mensajes viejos, chats apagados y el asistente apagado", async () => {
  const old = await upsertChat({ jid: "1@lid" }); await addCustomerMessage(old.id, "a", "x", ago(3600));
  const off = await upsertChat({ jid: "2@lid" }); await addCustomerMessage(off.id, "b", "x", ago(20));
  await db()`update gym.chats set ai_enabled = false where id = ${off.id}`;
  await answerPending(deps); assert.equal(prompts.length, 0);
  await db()`update gym.chats set ai_enabled = true`; await setSetting("config", {});
  await answerPending(deps); assert.equal(prompts.length, 0);
});
test("si el envío o la IA fallan, avisa al equipo y no reintenta en bucle", async () => {
  const c = await upsertChat({ jid: "1@lid" });
  await addCustomerMessage(c.id, "a", "x", ago(20)); fail = true;
  await answerPending(deps); await answerPending(deps);
  assert.match((await chatRow(c.id)).attention, /sin conexión/); assert.equal(prompts.length, 1);
  assert.equal((await db()`select status from gym.messages where role = 'ai'`)[0]!.status, "failed");
});
test("envía una sola vez lo escrito en el panel", async () => {
  const c = await upsertChat({ jid: "1@lid" });
  await db()`insert into gym.messages (chat_id, role, text, status) values (${c.id}, 'staff', 'buenas', 'pending')`;
  await sendOutbox(deps); await sendOutbox(deps);
  assert.deepEqual(sent, ["1@lid:buenas"]);
});
test("las claves quedan cifradas en la base", async () => {
  await setSecret("openai", "sk-secreta");
  assert.doesNotMatch((await db()`select value from gym.secrets`)[0]!.value, /secreta/);
  assert.equal(await getSecret("openai"), "sk-secreta");
});
test("lee texto y marca los archivos", () => {
  const m = (message: any) => textOf({ key: {}, message } as any);
  assert.equal(m({ conversation: "hola" }), "hola");
  assert.equal(m({ ephemeralMessage: { message: { extendedTextMessage: { text: "x" } } } }), "x");
  assert.match(m({ audioMessage: {} })!, /audio/);
  assert.equal(m({ reactionMessage: { text: "👍" } }), null);
});
test("una orden del panel se entrega una vez y solo al servicio activo", async () => {
  await beat("A");
  await db()`update gym.worker set command = 'link'`;
  assert.equal(await beat("B"), null);
  assert.equal((await beat("A"))?.command, "link");
  assert.equal((await beat("A"))?.command, null);
  await db()`update gym.worker set beat = now() - interval '2 minutes'`;
  assert.ok(await beat("B")); assert.equal(await beat("A"), null);
});
