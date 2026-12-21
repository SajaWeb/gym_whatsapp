// Servicio que mantiene viva la sesión de WhatsApp Web. Corre en un equipo encendido 24/7; solo hace conexiones salientes.
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { hostname } from "node:os";
import { db, migrate } from "../lib/db.ts";
import { beat } from "./beat.ts";
import { answerPending, sendOutbox } from "./responder.ts";
import { WhatsApp } from "./whatsapp.ts";

const owner = `${hostname()}-${randomUUID().slice(0, 8)}`;
const wa = new WhatsApp(process.env.SESSION_FILE ?? "data/whatsapp.db");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let stopping = false;
// Evita que el Mac se suspenda mientras el servicio esté vivo (la pantalla sí puede apagarse).
if (process.env.KEEP_AWAKE && process.platform === "darwin") {
  spawn("/usr/bin/caffeinate", ["-is", "-w", String(process.pid)], { stdio: "ignore" }).on("error", () => {}).unref();
}

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  await wa.release();
  await db()`update gym.worker set owner = null, beat = null, status = 'disconnected', qr = null where id = 1 and owner = ${owner}`.catch(() => {});
  await db().end({ timeout: 5 }).catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

try { await migrate(); } catch (e) {
  const { code, message } = e as { code?: string; message: string };
  console.error(code === "28P01" ? "La contraseña de la base de datos no es correcta. Ejecuta: npm run clave-db" : `No se pudo conectar a la base de datos: ${message}`);
  process.exit(1);
}
while (!(await beat(owner))) { console.log("Ya hay otro servicio activo; esperando a que termine…"); await sleep(10_000); }
console.log("Servicio iniciado");
// Quedaron a medias en un cierre inesperado: no se sabe si salieron, así que no se repiten.
await db()`update gym.messages set status = 'failed' where status = 'sending'`;
await db()`update gym.worker set status = 'disconnected', qr = null, detail = null where id = 1`;
if (wa.hasSession) await wa.start();

let answering: Promise<unknown> | null = null;
while (!stopping) {
  try {
    const state = await beat(owner);
    if (!state) { console.error("Otro servicio tomó el control; me detengo."); await stop(1); break; }
    if (state.command === "link") await wa.start();
    if (state.command === "unlink") await wa.unlink();
    if (wa.open) {
      await sendOutbox(wa);
      // Sin await: una respuesta lenta no frena la marca de vida ni los envíos del equipo.
      answering ??= answerPending(wa).catch((e) => console.error("[ia]", e.message)).finally(() => { answering = null; });
    }
  } catch (e) { console.error("[servicio]", (e as Error).message); await sleep(5000); }
  await sleep(2000);
}
