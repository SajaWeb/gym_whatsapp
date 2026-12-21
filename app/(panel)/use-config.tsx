"use client";
import { useEffect, useState } from "react";
import type { Config } from "../../lib/config.ts";
import { call } from "../client.ts";

export function useConfig() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [saved, setSaved] = useState("");
  const [state, setState] = useState<{ kind: "" | "busy" | "ok" | "error"; text?: string }>({ kind: "" });
  useEffect(() => {
    call<Config>("config").then((c) => { setCfg(c); setSaved(JSON.stringify(c)); }, (e) => setState({ kind: "error", text: e.message }));
  }, []);
  const dirty = !!cfg && JSON.stringify(cfg) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save(next = cfg) {
    setState({ kind: "busy" });
    try {
      const c = await call<Config>("config", "PUT", next);
      setCfg(c); setSaved(JSON.stringify(c)); setState({ kind: "ok" });
      return true;
    } catch (e) { setState({ kind: "error", text: (e as Error).message }); return false; }
  }
  /** Edita una copia y la deja como nuevo valor. */
  const edit = (fn: (c: Config) => void) => { setCfg((c) => { const n = structuredClone(c!); fn(n); return n; }); setState({ kind: "" }); };
  return { cfg, edit, save, dirty, state };
}

export function SaveBar({ dirty, state, save }: Pick<ReturnType<typeof useConfig>, "dirty" | "state"> & { save: () => void }) {
  return (
    <div className="savebar" role="status">
      <span className={state.kind === "error" ? "error" : "muted"}>{state.kind === "error" ? state.text : dirty ? "Hay cambios sin guardar" : state.kind === "ok" ? "Guardado" : ""}</span>
      <button className="primary" disabled={!dirty || state.kind === "busy"} onClick={save}>{state.kind === "busy" ? "Guardando…" : "Guardar cambios"}</button>
    </div>
  );
}
