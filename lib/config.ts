import { z } from "zod";

// Hora de apertura "05:00-12:00, 15:00-21:00"; vacío = cerrado.
const RANGES = /^$|^([01]\d|2[0-3]):[0-5]\d-(([01]\d|2[0-3]):[0-5]\d|24:00)(\s*,\s*([01]\d|2[0-3]):[0-5]\d-(([01]\d|2[0-3]):[0-5]\d|24:00))*$/;
const validTimeZone = (tz: string) => {
  try { new Intl.DateTimeFormat("es", { timeZone: tz }); return true; } catch { return false; }
};
const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Solo minúsculas, números y _");
const unique = (xs: string[]) => new Set(xs).size === xs.length;

export const Config = z.object({
  gym: z.object({
    name: z.string().max(100).default("Mi gimnasio"),
    address: z.string().max(300).default(""),
    info: z.string().max(8000).default(""),
    timezone: z.string().refine(validTimeZone, "Zona horaria no válida").default("America/Bogota"),
  }).prefault({}),
  assistant: z.object({
    enabled: z.boolean().default(false),
    name: z.string().max(60).default("Sofía"),
    tone: z.string().max(300).default("Cercano, motivador y breve. Tutea al cliente."),
    instructions: z.string().max(8000).default(""),
    provider: z.enum(["openai", "kimi"]).default("openai"),
    model: z.string().min(1).max(80).default("gpt-6-luna"),
    waitSeconds: z.number().int().min(2).max(60).default(6),
    pauseMinutes: z.number().int().min(5).max(1440).default(60),
  }).prefault({}),
  // Índice 0 = domingo
  hours: z.array(z.string().trim().regex(RANGES, "Usa el formato 05:00-12:00, 15:00-21:00")).length(7)
    .default(["", "05:00-21:00", "05:00-21:00", "05:00-21:00", "05:00-21:00", "05:00-21:00", "07:00-13:00"]),
  services: z.array(z.object({
    id: key,
    name: z.string().min(1).max(80),
    minutes: z.number().int().min(10).max(480),
    capacity: z.number().int().min(1).max(200),
  })).max(30).refine((s) => unique(s.map((x) => x.id)), "Hay servicios repetidos")
    .default([{ id: "clase_de_prueba", name: "Clase de prueba", minutes: 60, capacity: 1 }]),
  fields: z.array(z.object({
    key,
    label: z.string().min(1).max(80),
    help: z.string().max(300).default(""),
    required: z.boolean().default(false),
  })).max(30).refine((f) => unique(f.map((x) => x.key)), "Hay campos repetidos")
    .default([
      { key: "nombre", label: "Nombre completo", help: "", required: true },
      { key: "objetivo", label: "Objetivo", help: "Bajar de peso, ganar músculo, salud…", required: false },
    ]),
  booking: z.object({
    minNoticeMinutes: z.number().int().min(0).max(10080).default(60),
    maxDaysAhead: z.number().int().min(1).max(180).default(30),
  }).prefault({}),
  google: z.object({
    spreadsheetId: z.string().max(200).default(""),
    calendarId: z.string().max(300).default(""),
    sheets: z.array(z.object({
      tab: z.string().min(1).max(200),
      mode: z.enum(["public", "private"]),
      phoneColumn: z.string().max(100).default(""),
      description: z.string().max(300).default(""),
    }).refine((s) => s.mode === "public" || s.phoneColumn.trim(), "Una hoja privada necesita la columna del teléfono"))
      .max(20).refine((s) => unique(s.map((x) => x.tab)), "Hay hojas repetidas").default([]),
  }).prefault({}),
});
export type Config = z.infer<typeof Config>;

/** Acepta el enlace completo de la hoja o solo su ID. */
export const spreadsheetIdFrom = (v: string) => v.match(/\/d\/([\w-]+)/)?.[1] ?? v.trim();
