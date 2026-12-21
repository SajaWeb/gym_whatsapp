import type { Appointment, Calendar } from "./agenda.ts";
import { getSetting, setSetting } from "./store.ts";

type Saved = Omit<Appointment, "start" | "end"> & { start: string; end: string };
/** Lee el calendario real pero guarda las citas de prueba aparte, sin tocar Google. */
export function testCalendar(real: Calendar | null): Calendar {
  const load = async () => (await getSetting<Saved[]>("test_appointments")) ?? [];
  return {
    async list(from, to) {
      const mine = (await load()).map((a) => ({ ...a, start: new Date(a.start), end: new Date(a.end) }));
      return [...(real ? await real.list(from, to) : []), ...mine.filter((a) => a.end > from && a.start < to)];
    },
    async create({ description: _, ...a }) {
      const id = `prueba-${Date.now()}`;
      await setSetting("test_appointments", [...(await load()), { ...a, id }]);
      return id;
    },
    async remove(id) { await setSetting("test_appointments", (await load()).filter((a) => a.id !== id)); },
  };
}
