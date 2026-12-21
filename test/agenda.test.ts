import assert from "node:assert/strict";
import { test } from "node:test";
import { type Appointment, book, type Calendar, cancel, slotsFor } from "../lib/agenda.ts";
import { Config } from "../lib/config.ts";
import { localParts, toInstant } from "../lib/time.ts";

const now = new Date("2026-12-21T12:00:00Z"); // lunes 07:00 en Bogotá
const cfg = Config.parse({ services: [{ id: "spinning", name: "Spinning", minutes: 60, capacity: 2 }, { id: "yoga", name: "Yoga", minutes: 60, capacity: 1 }] });
const at = (t: string, date = "2026-12-22") => toInstant(date, t, "America/Bogota");
export function fake(events: Appointment[] = []): Calendar & { events: Appointment[] } {
  return {
    events,
    async list(a, b) { await new Promise((r) => setTimeout(r, 5)); return events.filter((e) => e.end > a && e.start < b); },
    async create(a) { const id = `e${events.length}`; events.push({ ...a, id }); return id; },
    async remove(id) { events.splice(events.findIndex((e) => e.id === id), 1); },
  };
}
const req = { service: "spinning", date: "2026-12-22", time: "08:00", chat: "1", phone: "573001234567", data: { nombre: "Ana" } };

test("convierte horas locales, también con cambio de horario", () => {
  assert.equal(at("08:00").toISOString(), "2026-12-22T13:00:00.000Z");
  assert.equal(toInstant("2026-03-08", "09:00", "America/New_York").toISOString(), "2026-03-08T13:00:00.000Z");
  assert.deepEqual(localParts(toInstant("2026-12-22", "24:00", "America/Bogota"), "America/Bogota"), { date: "2026-12-23", time: "00:00" });
});
test("respeta horario, anticipación y límites de fecha", () => {
  const today = slotsFor(cfg, "spinning", "2026-12-21", [], now).map((s) => s.time);
  assert.equal(today[0], "08:00");
  assert.equal(today.at(-1), "20:00");
  assert.deepEqual(slotsFor(cfg, "spinning", "2026-12-27", [], now), []); // domingo cerrado
  assert.throws(() => slotsFor(cfg, "spinning", "2026-12-20", [], now), /ya pasó/);
  assert.throws(() => slotsFor(cfg, "spinning", "2027-06-01", [], now), /anticipación/);
  assert.throws(() => slotsFor(cfg, "spinning", "2026-02-31", [], now), /no válida/);
});
test("los cupos son por servicio y un evento manual bloquea", () => {
  const ev = (service?: string): Appointment => ({ id: "x", title: "", start: at("08:00"), end: at("09:00"), service });
  const free = (e: Appointment[]) => slotsFor(cfg, "spinning", "2026-12-22", e, now).find((s) => s.time === "08:00")?.free;
  assert.equal(free([ev("spinning")]), 1);
  assert.equal(free([ev("spinning"), ev("spinning")]), undefined);
  assert.equal(free([ev("yoga")]), 2);
  assert.equal(free([ev()]), undefined);
});
test("dos clientes simultáneos no toman el mismo último cupo", async () => {
  const cal = fake();
  const r = await Promise.allSettled(["1", "2", "3"].map((chat) => book(cal, cfg, { ...req, chat }, now)));
  assert.deepEqual(r.map((x) => x.status), ["fulfilled", "fulfilled", "rejected"]);
  assert.equal(cal.events.length, 2);
});
test("exige campos obligatorios, hora válida y no duplica", async () => {
  const cal = fake();
  await assert.rejects(book(cal, cfg, { ...req, data: {} }, now), /Nombre completo/);
  await assert.rejects(book(cal, cfg, { ...req, time: "08:30" }, now), /no está disponible/);
  await book(cal, cfg, req, now);
  await assert.rejects(book(cal, cfg, { ...req, service: "yoga" }, now), /ya tiene una cita/);
});
test("un cliente no puede cancelar la cita de otro", async () => {
  const cal = fake();
  await book(cal, cfg, req, now);
  await assert.rejects(cancel(cal, cfg, "2", "e0", now), /no tiene/);
  await cancel(cal, cfg, "1", "e0", now);
  assert.equal(cal.events.length, 0);
});
