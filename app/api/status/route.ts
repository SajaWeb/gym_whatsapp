import QRCode from "qrcode";
import { z } from "zod";
import { api, body, UserError } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { getConfig, getSecret, getServiceAccount } from "../../../lib/store.ts";

const worker = async () => (await db()`select status, qr, me, detail, command, coalesce(beat > now() - interval '45 seconds', false) as alive from gym.worker where id = 1`)[0]!;

export const GET = api(async () => {
  const [w, cfg, sa] = await Promise.all([worker(), getConfig(), getServiceAccount()]);
  const { provider } = cfg.assistant;
  return {
    alive: w.alive, status: w.alive ? w.status : "offline", me: w.me, detail: w.detail, waiting: !!w.command,
    qr: w.alive && w.qr ? await QRCode.toDataURL(w.qr, { margin: 1, width: 280 }) : null,
    assistantOn: cfg.assistant.enabled, provider, aiKey: !!(await getSecret(provider)), googleEmail: sa?.client_email ?? null,
  };
});
export const POST = api(async (req) => {
  const { command } = await body(req, z.object({ command: z.enum(["link", "unlink"]) }));
  if (!(await worker()).alive) throw new UserError("El servicio de WhatsApp no está encendido. Inícialo con: npm run worker");
  await db()`update gym.worker set command = ${command}, detail = null where id = 1`;
});
