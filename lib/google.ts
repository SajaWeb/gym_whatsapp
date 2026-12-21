import { auth as gauth, calendar as gcalendar } from "@googleapis/calendar";
import { sheets as gsheets, auth as sauth } from "@googleapis/sheets";
import { z } from "zod";
import type { Appointment, Calendar } from "./agenda.ts";
import { toInstant } from "./time.ts";

export const ServiceAccount = z.object({
  type: z.literal("service_account"),
  client_email: z.email(),
  private_key: z.string().includes("PRIVATE KEY"),
});
export type ServiceAccount = z.infer<typeof ServiceAccount>;
const credentials = (sa: ServiceAccount) => ({ client_email: sa.client_email, private_key: sa.private_key });

export function googleCalendar(sa: ServiceAccount, calendarId: string, tz: string): Calendar {
  const api = gcalendar({
    version: "v3", timeout: 20_000,
    auth: new gauth.GoogleAuth({ credentials: credentials(sa), scopes: ["https://www.googleapis.com/auth/calendar.events"] }),
  });
  return {
    async list(from, to) {
      const out: Appointment[] = [];
      let pageToken: string | undefined;
      do {
        const { data } = await api.events.list({
          calendarId, timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: true, maxResults: 2500, pageToken,
        });
        for (const e of data.items ?? []) {
          // "Disponible" en Google Calendar no ocupa el horario.
          if (e.status === "cancelled" || e.transparency === "transparent" || !e.id) continue;
          const at = (t: typeof e.start) => (t?.dateTime ? new Date(t.dateTime) : toInstant(t!.date!, "00:00", tz));
          const p = e.extendedProperties?.private;
          out.push({ id: e.id, title: e.summary ?? "(sin título)", start: at(e.start), end: at(e.end), service: p?.gymService, chat: p?.gymChat });
        }
        pageToken = data.nextPageToken ?? undefined;
      } while (pageToken);
      return out;
    },
    async create(a) {
      const { data } = await api.events.insert({
        calendarId,
        requestBody: {
          summary: a.title, description: a.description,
          start: { dateTime: a.start.toISOString(), timeZone: tz }, end: { dateTime: a.end.toISOString(), timeZone: tz },
          extendedProperties: { private: { gymService: a.service, gymChat: a.chat } },
        },
      });
      return data.id!;
    },
    async remove(id) { await api.events.delete({ calendarId, eventId: id }); },
  };
}

export interface Sheets { tabs(): Promise<string[]>; rows(tab: string): Promise<string[][]> }

export function googleSheets(sa: ServiceAccount, spreadsheetId: string): Sheets {
  const api = gsheets({
    version: "v4", timeout: 20_000,
    auth: new sauth.GoogleAuth({ credentials: credentials(sa), scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] }),
  });
  return {
    async tabs() {
      const { data } = await api.spreadsheets.get({ spreadsheetId, fields: "sheets.properties.title" });
      return (data.sheets ?? []).map((s) => s.properties!.title!);
    },
    async rows(tab) {
      const { data } = await api.spreadsheets.values.get({ spreadsheetId, range: `'${tab.replaceAll("'", "''")}'` });
      return ((data.values ?? []) as unknown[][]).map((r) => r.map(String));
    },
  };
}

/** Mensaje entendible para errores de Google. */
export function googleError(e: unknown): string {
  const err = e as { status?: number; code?: number | string; message?: string };
  const code = Number(err.status ?? err.code);
  if (code === 404) return "Google no lo encuentra. Revisa el enlace o ID y que esté compartido con el correo del robot.";
  if (code === 403) return "Sin permiso. Compártelo con el correo del robot y revisa que la API esté habilitada en Google Cloud.";
  return `Google respondió: ${err.message ?? "error desconocido"}`;
}

const digits = (s: string) => s.replace(/\D/g, "");
/** Compara teléfonos aunque la hoja no tenga el indicativo del país. */
export function samePhone(a: string, b: string) {
  const [x, y] = [digits(a), digits(b)].sort((p, q) => p.length - q.length) as [string, string];
  return x.length >= 8 && y.endsWith(x);
}
export function rowsForPhone(rows: string[][], column: string, phone: string) {
  const header = rows[0] ?? [];
  const i = header.findIndex((h) => h.trim().toLowerCase() === column.trim().toLowerCase());
  if (i < 0) throw new Error(`La hoja no tiene la columna "${column}"`);
  return rows.slice(1).filter((r) => samePhone(r[i] ?? "", phone));
}
export const asTable = (header: string[], rows: string[][]) =>
  JSON.stringify(rows.map((r) => Object.fromEntries(header.map((h, i) => [h || `col${i + 1}`, r[i] ?? ""]))));
