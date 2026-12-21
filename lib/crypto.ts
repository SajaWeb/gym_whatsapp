import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function secret(purpose: string) {
  const s = process.env.APP_SECRET ?? "";
  if (s.length < 32) throw new Error("APP_SECRET debe tener al menos 32 caracteres (openssl rand -hex 32)");
  return createHmac("sha256", s).update(purpose).digest();
}

export function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secret("secretos"), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function open(sealed: string) {
  const b = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", secret("secretos"), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

const equal = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export function checkPassword(given: string) {
  const real = process.env.ADMIN_PASSWORD ?? "";
  if (real.length < 10) throw new Error("ADMIN_PASSWORD debe tener al menos 10 caracteres");
  return equal(given, real);
}

export const SESSION_DAYS = 14;
// La firma incluye la contraseña: al cambiarla se cierran todas las sesiones.
const sign = (exp: string) => createHmac("sha256", secret("sesion")).update(`${exp}.${process.env.ADMIN_PASSWORD ?? ""}`).digest("hex");
export function newSession() {
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  return `${exp}.${sign(exp)}`;
}
export function validSession(token: string | undefined) {
  const [exp, mac] = (token ?? "").split(".");
  return !!exp && !!mac && Number(exp) > Date.now() && equal(mac, sign(exp));
}
