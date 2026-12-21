"use client";
import { useState } from "react";
import { PROVIDERS, type Provider } from "../../../lib/providers.ts";
import { call, usePoll } from "../../client.ts";
import type { Status } from "../nav.tsx";
import { SaveBar, useConfig } from "../use-config.tsx";

type Check = { sheets: null | { ok: true; value: { tab: string; columns: string[] }[] } | { ok: false; error: string }; calendar: null | { ok: true } | { ok: false; error: string } };

export default function Conexiones() {
  const st = usePoll<Status>("status", 4000);
  return (
    <div className="page">
      <h1>Conexiones</h1>
      {st.error && <p className="error">{st.error}</p>}
      {st.data ? <><WhatsApp s={st.data} refresh={st.refresh} /><Secret s={st.data} refresh={st.refresh} /><Google s={st.data} refresh={st.refresh} /></> : !st.error && <p className="muted">Cargando…</p>}
    </div>
  );
}

function WhatsApp({ s, refresh }: { s: Status; refresh: () => void }) {
  const [error, setError] = useState("");
  const send = (command: string) => { setError(""); call("status", "POST", { command }).then(refresh, (e) => setError(e.message)); };
  return (
    <section><h2>WhatsApp</h2>
      {s.status === "offline" && <div className="notice"><b>El servicio de WhatsApp está apagado.</b> En el equipo que quedará encendido, ejecuta <code>npm run worker</code>.</div>}
      {s.status === "open" && <div className="between"><p><span className="dot on">Conectado</span> {s.me && `+${s.me}`}</p>
        <button className="danger" onClick={() => { if (confirm("¿Desvincular este WhatsApp? La IA dejará de responder hasta que escanees otro QR.")) send("unlink"); }}>Desvincular</button></div>}
      {s.status === "connecting" && <p className="muted">Conectando…</p>}
      {s.status === "disconnected" && <>
        {s.detail && <p className="notice soft">{s.detail}</p>}
        <button className="primary" disabled={s.waiting} onClick={() => send("link")}>{s.waiting ? "Generando QR…" : "Enlazar WhatsApp"}</button></>}
      {s.status === "qr" && s.qr && <div className="qr">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.qr} width={280} height={280} alt="Código QR para enlazar WhatsApp" />
        <ol><li>Abre WhatsApp en el celular del gimnasio.</li><li>Entra a <b>Dispositivos vinculados</b>.</li><li>Toca <b>Vincular un dispositivo</b> y escanea el código.</li></ol></div>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function Secret({ s, refresh }: { s: Status; refresh: () => void }) {
  const [value, setValue] = useState("");
  const [provider, setProvider] = useState<Provider>(s.provider);
  const p = PROVIDERS[provider];
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const save = () => { setMsg({ text: "Comprobando…" }); call("secrets", "PUT", { key: provider, value }).then(() => { setValue(""); setMsg({ text: `Clave guardada. Ahora responde ${p.name}.` }); refresh(); }, (e) => setMsg({ bad: true, text: e.message })); };
  return (
    <section><h2>Inteligencia artificial</h2>
      <p><span className={`dot ${s.aiKey ? "on" : "off"}`}>{s.aiKey ? `Responde ${PROVIDERS[s.provider].name}` : "Falta la clave"}</span></p>
      <div className="inline"><label>Proveedor<select value={provider} onChange={(e) => { setProvider(e.target.value as Provider); setMsg(null); }}>{Object.entries(PROVIDERS).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select></label>
        <label className="grow">{`Clave de API (${p.keysAt})`}<input type="password" autoComplete="off" placeholder="sk-…" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <button disabled={!value.trim()} onClick={save}>Guardar clave</button></div>
      {msg && <p className={msg.bad ? "error" : "muted"} role="status">{msg.text}</p>}
    </section>
  );
}

function Google({ s, refresh }: { s: Status; refresh: () => void }) {
  const { cfg, edit, save, dirty, state } = useConfig();
  const [json, setJson] = useState("");
  const [error, setError] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  async function verify() {
    setBusy(true); setError("");
    try { if (!dirty || await save()) setCheck(await call<Check>("google")); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const saveJson = () => { setError(""); call("secrets", "PUT", { key: "google", value: json }).then(() => { setJson(""); refresh(); }, (e) => setError(e.message)); };
  const tabs = check?.sheets?.ok ? check.sheets.value : null;
  const known = [...new Set([...(tabs?.map((t) => t.tab) ?? []), ...(cfg?.google.sheets.map((x) => x.tab) ?? [])])];
  return (
    <section><h2>Google Sheets y Calendar</h2>
      {s.googleEmail
        ? <div className="notice soft">Comparte la hoja (como <b>Lector</b>) y el calendario (con permiso para <b>hacer cambios en los eventos</b>) con este correo: <code>{s.googleEmail}</code></div>
        : <p className="muted">Pega el JSON de una cuenta de servicio de Google Cloud. El archivo README explica cómo crearla.</p>}
      <details open={!s.googleEmail}><summary>{s.googleEmail ? "Cambiar cuenta de servicio" : "Cuenta de servicio"}</summary>
        <label>Contenido del archivo JSON<textarea rows={4} spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} /></label>
        <button disabled={!json.trim()} onClick={saveJson}>Guardar cuenta</button></details>
      {error && <p className="error" role="alert">{error}</p>}
      {cfg && s.googleEmail && <>
        <label>Enlace de Google Sheets<input placeholder="https://docs.google.com/spreadsheets/d/…" value={cfg.google.spreadsheetId} onChange={(e) => edit((c) => { c.google.spreadsheetId = e.target.value; })} /></label>
        {check?.sheets && !check.sheets.ok && <p className="error">{check.sheets.error}</p>}
        <label>ID del calendario<input placeholder="correo@gmail.com o …@group.calendar.google.com" value={cfg.google.calendarId} onChange={(e) => edit((c) => { c.google.calendarId = e.target.value; })} /></label>
        {check?.calendar && (check.calendar.ok ? <p className="dot on">Calendario accesible</p> : <p className="error">{check.calendar.error}</p>)}
        <button disabled={busy} onClick={() => void verify()}>{busy ? "Comprobando…" : "Guardar y comprobar"}</button>
        {known.length > 0 && <><h3>Qué puede leer la IA</h3>
          <p className="muted"><b>Pública:</b> cualquier cliente puede preguntar por su contenido. <b>Privada:</b> cada cliente recibe solo las filas con su propio número.</p>
          {known.map((tab) => {
            const i = cfg.google.sheets.findIndex((x) => x.tab === tab);
            const sh = cfg.google.sheets[i];
            const cols = tabs?.find((t) => t.tab === tab)?.columns.filter(Boolean) ?? [];
            return <div className="item" key={tab}>
              <label>{tab}<select value={sh?.mode ?? "off"} onChange={(e) => edit((c) => {
                const mode = e.target.value;
                if (mode === "off") c.google.sheets.splice(i, 1);
                else if (i < 0) c.google.sheets.push({ tab, mode: mode as "public", phoneColumn: "", description: "" });
                else c.google.sheets[i]!.mode = mode as "public";
              })}><option value="off">No usar</option><option value="public">Pública</option><option value="private">Privada</option></select></label>
              {sh?.mode === "private" && <label>Columna del teléfono{cols.length
                ? <select value={sh.phoneColumn} onChange={(e) => edit((c) => { c.google.sheets[i]!.phoneColumn = e.target.value; })}><option value="">Elige…</option>{[...new Set([...cols, sh.phoneColumn].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}</select>
                : <input value={sh.phoneColumn} onChange={(e) => edit((c) => { c.google.sheets[i]!.phoneColumn = e.target.value; })} />}</label>}
              {sh && <label className="wide">Qué contiene<input placeholder="Ej.: precios de los planes" value={sh.description} onChange={(e) => edit((c) => { c.google.sheets[i]!.description = e.target.value; })} /></label>}
            </div>;
          })}</>}
        <SaveBar dirty={dirty} state={state} save={() => void save()} />
      </>}
    </section>
  );
}
