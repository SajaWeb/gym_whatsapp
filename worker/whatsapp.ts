import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import type { Boom } from "@hapi/boom";
import makeWASocket, {
  Browsers, DisconnectReason, generateMessageIDV2, makeCacheableSignalKeyStore, normalizeMessageContent, useSqliteAuthState,
  type WAMessage, type WASocket,
} from "baileys";
import P from "pino";
import { db } from "../lib/db.ts";
import { addCustomerMessage, getConfig, staffTookOver, upsertChat } from "../lib/store.ts";

const PN = "@s.whatsapp.net";

export function textOf(m: WAMessage): string | null {
  const c = normalizeMessageContent(m.message);
  if (!c) return null;
  const text = c.conversation ?? c.extendedTextMessage?.text;
  if (text) return text;
  const media = (kind: string, caption?: string | null) => `[${kind}]${caption ? ` ${caption}` : ""}`;
  if (c.imageMessage) return media("Envió una imagen que no puedes ver", c.imageMessage.caption);
  if (c.videoMessage) return media("Envió un video que no puedes ver", c.videoMessage.caption);
  if (c.audioMessage) return media("Envió un audio que no puedes escuchar; pídele que lo escriba");
  if (c.documentMessage) return media("Envió un documento que no puedes abrir", c.documentMessage.caption);
  if (c.locationMessage) return media("Envió una ubicación");
  if (c.contactMessage) return media("Envió un contacto");
  // Reacciones, stickers y mensajes de protocolo no necesitan respuesta.
  return null;
}

export class WhatsApp {
  private sock?: WASocket;
  private close?: () => void;
  private file: string;
  constructor(file: string) { this.file = file; }

  get open() { return this.sock?.status === "open"; }
  get hasSession() { return existsSync(this.file); }
  newId = () => generateMessageIDV2(this.sock?.user?.id);

  private async report(status: string, extra: { qr?: string | null; me?: string | null; detail?: string | null } = {}) {
    await db()`update gym.worker set status = ${status}, qr = ${extra.qr ?? null}, me = ${extra.me ?? null}, detail = ${extra.detail ?? null} where id = 1`;
  }

  async start() {
    if (this.sock) return;
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const { state, saveCreds, close } = await useSqliteAuthState({ dbPath: this.file, driver: "node:sqlite" });
    const linked = !!state.creds.me;
    const logger = P({ level: "error" });
    this.close = close;
    const sock = this.sock = makeWASocket({
      logger,
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
      browser: Browsers.appropriate("Chrome"),
      autoConnect: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async (key) => {
        const [m] = await db()`select text from gym.messages where wa_id = ${key.id ?? ""} and (role <> 'customer') = ${!!key.fromMe}`;
        return m ? { conversation: m.text } : undefined;
      },
    });
    const safe = (what: string, p: Promise<unknown>) => p.catch((e) => console.error(`[${what}]`, (e as Error).message));
    sock.ev.on("creds.update", () => safe("sesión", saveCreds()));
    sock.ev.on("messages.upsert", ({ messages }) => { for (const m of messages) safe("mensaje", this.receive(m)); });
    sock.ev.on("connection.update", (u) => {
      if (this.sock !== sock) return;
      if (u.qr) safe("estado", this.report("qr", { qr: u.qr }));
      if (u.connection === "open") {
        console.log("WhatsApp conectado");
        safe("estado", this.report("open", { me: sock.user?.id.split(/[:@]/)[0] }));
      }
      if (u.connection === "close") safe("estado", this.closed(sock, (u.lastDisconnect?.error as Boom | undefined)?.output?.statusCode));
    });
    await this.report("connecting");
    console.log(linked ? "Reconectando la sesión guardada…" : "Esperando que escaneen el QR en el panel…");
    // Sin await: connect() no termina hasta que escanean el QR y frenaría la marca de vida.
    void sock.connect().catch((e) => console.error("[conexión]", (e as Error).message));
  }

  private async closed(sock: WASocket, code?: number) {
    console.log("Conexión cerrada", code ?? "");
    if (code === DisconnectReason.loggedOut) {
      await this.release();
      this.forget();
      return this.report("disconnected", { detail: "La sesión se cerró. Vuelve a escanear el QR." });
    }
    // Baileys reintenta solo; "reconnecting" se fija justo después de emitir el evento.
    await new Promise((r) => setTimeout(r, 50));
    if (this.sock !== sock) return;
    if (["reconnecting", "connecting", "open"].includes(sock.status)) return sock.status === "open" ? undefined : this.report("connecting");
    const linked = !!sock.authState.creds.me;
    await this.release();
    if (!linked) this.forget();
    await this.report("disconnected", {
      detail: !linked ? "El QR venció. Genera uno nuevo."
        : code === DisconnectReason.connectionReplaced ? "Otra copia del servicio usa esta misma sesión. Ciérrala y reconecta."
        : code === DisconnectReason.forbidden ? "WhatsApp rechazó el número (403). Revisa en el celular si fue restringido."
        : `Conexión cerrada (código ${code ?? "desconocido"}).`,
    });
  }

  /** Cierra la conexión conservando la sesión guardada. */
  async release() {
    const sock = this.sock;
    this.sock = undefined;
    await sock?.destroy().catch(() => {});
    this.close?.();
    this.close = undefined;
  }
  private forget() { for (const s of ["", "-wal", "-shm", "-journal"]) rmSync(this.file + s, { force: true }); }

  async unlink() {
    const sock = this.sock;
    this.sock = undefined; // para que closed() ignore el cierre que provoca logout
    if (sock?.status === "open") await sock.logout().catch((e) => console.error("[desvincular]", (e as Error).message));
    await sock?.destroy().catch(() => {});
    await this.release();
    this.forget();
    await this.report("disconnected");
  }

  send = async (jid: string, text: string, messageId: string) => {
    if (!this.sock || !this.open) throw new Error("WhatsApp no está conectado");
    await this.sock.sendMessage(jid, { text }, { messageId });
  };
  typing = async (jid: string) => { await this.sock?.sendPresenceUpdate("composing", jid); };

  private async receive(m: WAMessage) {
    const { remoteJid: jid, remoteJidAlt: alt, fromMe, id } = m.key;
    // Solo chats individuales: ni grupos, ni estados, ni canales.
    if (!jid || !id || !(jid.endsWith(PN) || jid.endsWith("@lid"))) return;
    const text = textOf(m);
    if (!text) return;
    const me = this.sock?.user;
    if ([me?.id, me?.lid].some((x) => x && x.split(/[:@]/)[0] === jid.split(/[:@]/)[0])) return;
    const pn = [jid, alt].find((j) => j?.endsWith(PN)) ?? (await this.sock?.signalRepository.lidMapping.getPNForLID(jid)) ?? "";
    const chat = await upsertChat({ jid, alt, phone: pn.split(/[:@]/)[0], name: fromMe ? undefined : m.pushName ?? undefined });
    const at = new Date(Number(m.messageTimestamp ?? 0) * 1000 || Date.now());
    if (!fromMe) { await addCustomerMessage(chat.id, id, text, at); return; }
    // Enviado por este mismo servicio (ya guardado) o por una persona desde el celular.
    const [added] = await db()`insert into gym.messages (chat_id, wa_id, role, text, status, created_at)
      values (${chat.id}, ${id}, 'staff', ${text}, 'sent', ${at}) on conflict (wa_id) do nothing returning id`;
    if (added && Date.now() - +at < 10 * 60_000) await staffTookOver(chat.id, (await getConfig()).assistant.pauseMinutes);
  }
}
