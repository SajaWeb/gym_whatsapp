"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { call } from "../../client.ts";
type View = { messages: { id: number; role: string; text: string }[]; chat: { data: Record<string, string>; attention: string | null } };
export default function Probar() {
  const [v, setV] = useState<View | null>(null);
  const [text, setText] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const load = () => call<View>("test").then(setV, (e) => setError(e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [v, busy]);
  async function send(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(t); setText(""); setError("");
    try { setV(await call<View>("test", "POST", { text: t, phone })); }
    catch (e) { setError((e as Error).message); await load(); }
    setBusy("");
  }
  return (
    <div className="page test">
      <div className="between"><h1>Probar</h1><button disabled={!!busy} onClick={() => call("test", "DELETE").then(load, (e) => setError(e.message))}>Empezar de nuevo</button></div>
      <p className="muted">Escribe como si fueras un cliente. Usa tu configuración y tus datos reales, pero no envía WhatsApp ni crea citas en Google Calendar.</p>
      <label>Número simulado (para probar hojas privadas)<input inputMode="tel" placeholder="573001234567" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <div className="messages">
        {v?.messages.map((m) => <div key={m.id} className={`msg ${m.role}`}><p>{m.text}</p></div>)}
        {busy && <><div className="msg customer"><p>{busy}</p></div><div className="msg ai"><p className="muted">Escribiendo…</p></div></>}
        <div ref={end} />
      </div>
      {v?.chat.attention && <p className="notice">Pasaría a una persona: {v.chat.attention}</p>}
      {v && Object.keys(v.chat.data).length > 0 && <dl className="facts">{Object.entries(v.chat.data).map(([k, x]) => <div key={k}><dt>{k.replaceAll("_", " ")}</dt><dd>{x}</dd></div>)}</dl>}
      {error && <p className="error" role="alert">{error}</p>}
      <form className="composer" onSubmit={send}><input aria-label="Mensaje" placeholder="Hola, ¿cuánto vale la mensualidad?" value={text} onChange={(e) => setText(e.target.value)} /><button className="primary" disabled={!text.trim() || !!busy}>Enviar</button></form>
    </div>
  );
}
