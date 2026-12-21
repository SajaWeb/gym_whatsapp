import { cookies } from "next/headers";
import { z } from "zod";
import { api, body, COOKIE, cookieOptions, UserError } from "../../../lib/api.ts";
import { checkPassword, newSession } from "../../../lib/crypto.ts";
import { db, migrate } from "../../../lib/db.ts";

let ready: Promise<void> | undefined;
export const POST = api(async (req) => {
  // Crea las tablas la primera vez, por si el panel se abre antes que el servicio de WhatsApp.
  await (ready ??= migrate().catch((e) => { ready = undefined; throw e; }));
  const { password } = await body(req, z.object({ password: z.string().max(500) }));
  const ip = req.headers.get("x-real-ip") ?? "local";
  const sql = db();
  await sql`delete from gym.login_failures where at < now() - interval '15 minutes'`;
  // Se registra antes de comprobar, para que los intentos simultáneos también cuenten.
  const [{ n }] = await sql`with x as (insert into gym.login_failures (ip) values (${ip})) select count(*)::int as n from gym.login_failures where ip = ${ip}` as unknown as [{ n: number }];
  if (n >= 10) throw new UserError("Demasiados intentos. Espera 15 minutos.", 429);
  if (!checkPassword(password)) throw new UserError("Contraseña incorrecta", 401);
  await sql`delete from gym.login_failures where ip = ${ip}`;
  (await cookies()).set(COOKIE, newSession(), cookieOptions);
}, { open: true });
