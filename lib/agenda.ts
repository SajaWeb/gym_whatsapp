import type { Config } from "./config.ts";
import { addDays, clock, human, isDate, localParts, minutes, toInstant, weekday } from "./time.ts";

export type Appointment = {
  id: string; title: string; start: Date; end: Date;
  /** Solo en citas creadas por el asistente. */
  service?: string; chat?: string;
};
export type NewAppointment = { title: string; description: string; start: Date; end: Date; service: string; chat: string };
export interface Calendar {
  list(from: Date, to: Date): Promise<Appointment[]>;
  create(a: NewAppointment): Promise<string>;
  remove(id: string): Promise<void>;
}

/** Error cuyo mensaje se le puede mostrar al asistente para que se lo explique al cliente. */
export class AgendaError extends Error {}

const overlaps = (a: { start: Date; end: Date }, b: { start: Date; end: Date }) => a.start < b.end && b.start < a.end;

export function slotsFor(cfg: Config, serviceId: string, date: string, events: Appointment[], now: Date) {
  const service = cfg.services.find((s) => s.id === serviceId);
  if (!service) throw new AgendaError("Ese servicio no existe.");
  if (!isDate(date)) throw new AgendaError("Fecha no válida; usa AAAA-MM-DD.");
  const tz = cfg.gym.timezone;
  const today = localParts(now, tz).date;
  if (date < today) throw new AgendaError("Esa fecha ya pasó.");
  if (date > addDays(today, cfg.booking.maxDaysAhead)) throw new AgendaError(`Solo se agenda con hasta ${cfg.booking.maxDaysAhead} días de anticipación.`);
  const earliest = now.getTime() + cfg.booking.minNoticeMinutes * 60_000;

  const out: { time: string; start: Date; end: Date; free: number }[] = [];
  for (const range of cfg.hours[weekday(date)]!.split(",").map((r) => r.trim()).filter(Boolean)) {
    const [open, close] = range.split("-").map(minutes) as [number, number];
    for (let m = open; m + service.minutes <= close; m += service.minutes) {
      const start = toInstant(date, clock(m), tz);
      const slot = { start, end: new Date(start.getTime() + service.minutes * 60_000) };
      if (start.getTime() < earliest) continue;
      const hits = events.filter((e) => overlaps(e, slot));
      // Un evento puesto a mano en el calendario bloquea el horario completo.
      if (hits.some((e) => !e.service)) continue;
      const free = service.capacity - hits.filter((e) => e.service === serviceId).length;
      if (free > 0) out.push({ time: clock(m), ...slot, free });
    }
  }
  return out;
}

const dayEvents = (cal: Calendar, cfg: Config, date: string) =>
  cal.list(toInstant(date, "00:00", cfg.gym.timezone), toInstant(addDays(date, 1), "00:00", cfg.gym.timezone));

export async function availability(cal: Calendar, cfg: Config, service: string, date: string, now: Date) {
  if (!isDate(date)) throw new AgendaError("Fecha no válida; usa AAAA-MM-DD.");
  return slotsFor(cfg, service, date, await dayEvents(cal, cfg, date), now);
}

export async function upcoming(cal: Calendar, cfg: Config, chat: string, now: Date) {
  const to = new Date(now.getTime() + (cfg.booking.maxDaysAhead + 2) * 864e5);
  return (await cal.list(now, to)).filter((e) => e.chat === chat).sort((a, b) => +a.start - +b.start);
}

// Las reservas van de a una para que dos clientes no tomen el mismo último cupo.
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

export function book(cal: Calendar, cfg: Config, req: {
  service: string; date: string; time: string; chat: string; phone: string; data: Record<string, string>;
}, now: Date) {
  return exclusive(async () => {
    const missing = cfg.fields.filter((f) => f.required && !req.data[f.key]?.trim());
    if (missing.length) throw new AgendaError(`Antes de agendar falta guardar: ${missing.map((f) => `${f.label} (${f.key})`).join(", ")}.`);
    const slots = await availability(cal, cfg, req.service, req.date, now);
    const slot = slots.find((s) => s.time === req.time);
    if (!slot) {
      throw new AgendaError(`${req.date} ${req.time} no está disponible. Horarios libres ese día: ${slots.map((s) => s.time).join(", ") || "ninguno"}.`);
    }
    if ((await upcoming(cal, cfg, req.chat, now)).some((e) => overlaps(e, slot))) {
      throw new AgendaError("El cliente ya tiene una cita a esa hora.");
    }
    const service = cfg.services.find((s) => s.id === req.service)!;
    const who = req.data.nombre || req.phone || "Cliente de WhatsApp";
    await cal.create({
      title: `${service.name}: ${who}`,
      description: [
        `Teléfono: ${req.phone || "desconocido"}`,
        ...cfg.fields.filter((f) => req.data[f.key]).map((f) => `${f.label}: ${req.data[f.key]}`),
        "Agendado por el asistente de WhatsApp",
      ].join("\n"),
      start: slot.start, end: slot.end, service: req.service, chat: req.chat,
    });
    return `${service.name}, ${human(slot.start, cfg.gym.timezone)}`;
  });
}

export async function cancel(cal: Calendar, cfg: Config, chat: string, id: string, now: Date) {
  const mine = (await upcoming(cal, cfg, chat, now)).find((e) => e.id === id);
  if (!mine) throw new AgendaError("Ese cliente no tiene una cita futura con ese id.");
  await cal.remove(id);
  return `${mine.title}, ${human(mine.start, cfg.gym.timezone)}`;
}
