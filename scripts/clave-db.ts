// Cambia la contraseña de DATABASE_URL en .env.local sin mostrarla, y prueba la conexión: npm run clave-db
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import postgres from "postgres";

const FILE = ".env.local";
const env = readFileSync(FILE, "utf8");
const m = env.match(/^DATABASE_URL=\s*["']?(postgres(?:ql)?:\/\/[^:\s]+):.*@([\w.-]+:\d+\/\w+).*$/m);
if (!m) { console.error("DATABASE_URL no tiene la forma esperada en .env.local"); process.exit(1); }

process.stdout.write("Pega la contraseña de la base de datos y presiona Enter (no se verá): ");
const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, cb) => cb() }), terminal: true });
const password = (await new Promise<string>((r) => rl.question("", r))).trim();
rl.close();
console.log();
if (!password) { console.error("No escribiste nada; no cambié el archivo."); process.exit(1); }

const url = `${m[1]}:${encodeURIComponent(password)}@${m[2]}?sslmode=require`;
const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 15 });
try {
  await sql`select 1`;
  writeFileSync(FILE, env.replace(m[0], () => `DATABASE_URL=${url}`));
  console.log("Conexión correcta. Guardado en .env.local");
} catch (e) {
  // Solo el código: el mensaje completo podría incluir la contraseña.
  const code = String((e as { code?: string }).code ?? "");
  console.error(`No conectó (${/^\w+$/.test(code) ? code : "sin código"}); no cambié el archivo.${code === "28P01" ? " La contraseña no es correcta." : ""}`);
  process.exitCode = 1;
}
await sql.end({ timeout: 3 });
