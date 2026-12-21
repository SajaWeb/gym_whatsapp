"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { call, usePoll } from "../client.ts";

type Row = { id: number; name: string; phone: string; unread: number; attention: string | null; ai_on: boolean; last: string | null; updated_at: string };
type Msg = { id: number; role: "customer" | "ai" | "staff"; text: string; status: string; created_at: string };
type Detail = { chat: Row & { data: Record<string, string>; ai_enabled: boolean; ai_paused_until: string | null }; messages: Msg[] };
const WHO = { customer: "Cliente", ai: "IA", staff: "Equipo" };
const hour = (s: string) => new Date(s).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const title = (c: Row) => c.name || (c.phone ? `+${c.phone}` : "Cliente");

export default function Inbox() {
  const [id, setId] = useState<number | null>(null);
  const list = usePoll<Row[]>("chats", 6000);
  return (
    <div className={`inbox ${id ? "reading" : ""}`}>
      <section className="list" aria-label="Conversaciones">
        <h1>Conversaciones</h1>
        {list.error && <p className="error">{list.error}</p>}
        {list.data?.length === 0 && <p className="muted pad">Aún no hay mensajes. Enlaza WhatsApp en Conexiones y aquí aparecerá cada cliente que escriba.</p>}
        {list.data?.map((c) => (
          <button key={c.id} className="chat" aria-current={c.id === id} onClick={() => setId(c.id)}>
            <span className="row"><b>{title(c)}</b>{c.unread > 0 && <span className="badge">{c.unread}</span>}</span>
            <span className="preview">{c.last}</span>
            {c.attention ? <span className="tag warn">Necesita atención</span> : !c.ai_on && <span className="tag">IA en pausa</span>}
          </button>
        ))}
      </section>
      {id ? <Chat key={id} id={id} back={() => setId(null)} changed={list.refresh} /> : <section className="empty"><p className="muted">Elige una conversación para leerla o responder.</p></section>}
    </div>
  );
}

function Chat({ id, back, changed }: { id: number; back: () => void; changed: () => void }) {
  const { data, error, refresh } = usePoll<Detail>(`chats/${id}`, 4000);
  const [text, setText] = useState("");
  const [fail, setFail] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const lastId = data?.messages.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lastId]);
  async function act(payload: object) {
    setFail("");
    try { await call(`chats/${id}`, "POST", payload); await refresh(); changed(); return true; }
    catch (e) { setFail((e as Error).message); return false; }
  }
  async function send(e: FormEvent) { e.preventDefault(); if (text.trim() && await act({ action: "send", text })) setText(""); }
  if (!data) return <section className="empty"><p className="muted">{error || "Cargando…"}</p></section>;
  const { chat, messages } = data;
  const facts = Object.entries(chat.data).filter(([, v]) => v);
  return (
    <section className="thread" aria-label={`Chat con ${title(chat)}`}>
      <header>
        <button className="back" onClick={back} aria-label="Volver">←</button>
        <div className="grow"><h2>{title(chat)}</h2>{chat.phone && <span className="muted">+{chat.phone}</span>}</div>
        <button onClick={() => act({ action: "ai", on: !chat.ai_on })}>{chat.ai_on ? "Pausar IA" : "Reactivar IA"}</button>
      </header>
      {chat.attention && <p className="notice">{chat.attention}</p>}
      {!chat.attention && chat.ai_enabled && !chat.ai_on && chat.ai_paused_until && <p className="notice soft">La IA vuelve a responder a las {hour(chat.ai_paused_until)}.</p>}
      {facts.length > 0 && <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k.replaceAll("_", " ")}</dt><dd>{v}</dd></div>)}</dl>}
      <div className="messages">
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            <p>{m.text}</p>
            <small>{WHO[m.role]} · {hour(m.created_at)}{m.status === "failed" ? " · No se envió" : ["pending", "sending"].includes(m.status) ? " · Enviando…" : ""}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      {(fail || error) && <p className="error" role="alert">{fail || error}</p>}
      <form className="composer" onSubmit={send}>
        <textarea aria-label="Mensaje" rows={2} placeholder="Escribe como equipo. La IA se pausa en este chat." value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button className="primary" disabled={!text.trim()}>Enviar</button>
      </form>
    </section>
  );
}
