"use client";
import { useState, type FormEvent } from "react";
import { call } from "../client.ts";
export default function Login() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await call("login", "POST", { password }); location.href = "/"; }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <main className="login">
      <form onSubmit={submit} className="card">
        <h1>Recepción</h1>
        <p className="muted">Panel de WhatsApp del gimnasio</p>
        <label>Contraseña<input type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
