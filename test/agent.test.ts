import assert from "node:assert/strict";
import { test } from "node:test";
import { runAgent } from "../lib/agent.ts";
import type { Calendar } from "../lib/agenda.ts";
import { Config, spreadsheetIdFrom } from "../lib/config.ts";
import { open, seal, newSession, validSession } from "../lib/crypto.ts";
import { samePhone } from "../lib/google.ts";

process.env.APP_SECRET = "x".repeat(32);
process.env.ADMIN_PASSWORD = "contraseña-larga";

type Step = { say: string } | { calls: [string, object | string][] };
export function fakeOpenAI(steps: Step[]) {
  const seen: any[] = [];
  return { seen, responses: { create: async (body: any) => {
    seen.push(structuredClone(body));
    const s = steps.shift()!;
    if ("say" in s) return { status: "completed", output_text: s.say, output: [{ type: "message" }] };
    return { status: "completed", output_text: "", output: s.calls.map(([name, a], i) => ({ type: "function_call", name, call_id: `c${i}`, arguments: typeof a === "string" ? a : JSON.stringify(a) })) };
  } } } as any;
}
const outputs = (body: any) => body.input.filter((i: any) => i.type === "function_call_output").map((i: any) => i.output);
const cfg = Config.parse({ google: { sheets: [{ tab: "Planes", mode: "public" }, { tab: "Socios", mode: "private", phoneColumn: "Celular" }] } });
const sheets = { tabs: async () => [], rows: async (t: string) => t === "Planes" ? [["Plan", "Precio"], ["Mensual", "90000"], ["Anual", "800000"]] : [["Nombre", "Celular", "Vence"], ["Ana", "300 123 4567", "2027-01-10"], ["Luis", "3009998877", "2027-02-01"]] };
const base = { cfg, history: [{ role: "customer" as const, text: "hola" }], calendar: null, sheets, saveData: async () => {}, now: () => new Date("2026-12-21T12:00:00Z") };

test("una hoja privada solo entrega las filas del propio número", async () => {
  const ai = fakeOpenAI([{ calls: [["consultar_mis_datos", { hoja: "Socios" }], ["consultar_hoja", { hoja: "Socios", buscar: null }], ["consultar_hoja", { hoja: "Planes", buscar: "anual" }]] }, { say: "ok" }]);
  await runAgent({ ...base, openai: ai, chat: { key: "1", phone: "573001234567", data: {} } });
  const [mine, denied, plans] = outputs(ai.seen[1]);
  assert.match(mine, /Ana/); assert.doesNotMatch(mine, /Luis/);
  assert.match(denied, /no válidos/);
  assert.match(plans, /800000/); assert.doesNotMatch(plans, /90000/);
});
test("sin número verificado no hay datos privados", async () => {
  const ai = fakeOpenAI([{ calls: [["consultar_mis_datos", { hoja: "Socios" }]] }, { say: "ok" }]);
  await runAgent({ ...base, openai: ai, chat: { key: "1", phone: "", data: {} } });
  assert.match(outputs(ai.seen[1])[0], /No se pudo verificar/);
});
test("guarda datos y agenda en la misma ronda; informa fallos sin inventar", async () => {
  const created: any[] = []; const saved: any[] = [];
  const calendar: Calendar = { list: async () => [], create: async (a) => { created.push(a); return "1"; }, remove: async () => {} };
  const book = ["crear_cita", { servicio: "clase_de_prueba", fecha: "2026-12-22", hora: "08:00" }] as [string, object];
  const ai = fakeOpenAI([{ calls: [book, ["guardar_datos", { datos: [{ campo: "nombre", valor: " Ana " }] }], book] }, { calls: [["crear_cita", "{mal"]] }, { say: "Listo" }]);
  const r = await runAgent({ ...base, openai: ai, calendar, saveData: async (d) => { saved.push({ ...d }); }, chat: { key: "1", phone: "57300", data: {} } });
  const out = outputs(ai.seen[2]);
  assert.match(out[0], /falta guardar/); assert.match(out[2], /Cita creada/); assert.match(out[3], /no válidos/);
  assert.equal(created.length, 1); assert.equal(created[0].title, "Clase de prueba: Ana");
  assert.deepEqual(saved, [{ nombre: "Ana" }]); assert.equal(r.text, "Listo");
});
test("pasa a humano y corta los bucles", async () => {
  const chat = { key: "1", phone: "", data: {} };
  const r = await runAgent({ ...base, openai: fakeOpenAI([{ calls: [["pasar_a_humano", { motivo: "queja" }]] }, { say: "Te escriben pronto" }]), chat });
  assert.equal(r.handoff, "queja");
  await assert.rejects(runAgent({ ...base, openai: fakeOpenAI(Array.from({ length: 9 }, () => ({ calls: [["nada", {}]] }))), chat }), /no llegó/);
});
test("teléfonos, enlaces, cifrado y sesión", () => {
  assert.ok(samePhone("+57 300 123 4567", "573001234567")); assert.ok(samePhone("3001234567", "573001234567"));
  assert.ok(!samePhone("", "573001234567")); assert.ok(!samePhone("4567", "573001234567")); assert.ok(!samePhone("3001234568", "573001234567"));
  assert.equal(spreadsheetIdFrom("https://docs.google.com/spreadsheets/d/abc-1_2/edit#gid=0"), "abc-1_2");
  assert.equal(open(seal("sk-ñ")), "sk-ñ");
  const s = newSession();
  assert.ok(validSession(s)); assert.ok(!validSession(s.replace(/^\d/, "9"))); assert.ok(!validSession("a.b")); assert.ok(!validSession(undefined));
  process.env.ADMIN_PASSWORD = "otra-contraseña"; assert.ok(!validSession(s));
  assert.throws(() => Config.parse({ hours: ["8-5", "", "", "", "", "", ""] }));
  assert.throws(() => Config.parse({ google: { sheets: [{ tab: "Socios", mode: "private" }] } }));
});
test("envía a cada proveedor solo las opciones que admite", async () => {
  const chat = { key: "1", phone: "", data: {} };
  const kimi = fakeOpenAI([{ calls: [["nada", {}]] }, { say: "ok" }]), openai = fakeOpenAI([{ say: "ok" }]);
  await runAgent({ ...base, cfg: Config.parse({ assistant: { provider: "kimi", model: "kimi-k3.1-pro" } }), openai: kimi, chat });
  await runAgent({ ...base, openai, chat });
  assert.deepEqual(kimi.seen[0].reasoning, { effort: "low" });
  assert.ok(!("store" in kimi.seen[0]) && !("include" in kimi.seen[0]));
  assert.equal(kimi.seen[1].input.at(-1).type, "function_call_output");
  assert.equal(openai.seen[0].store, false);
});
