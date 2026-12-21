"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export async function call<T = unknown>(path: string, method = "GET", data?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, { method, headers: data ? { "content-type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
  const json = await res.json().catch(() => ({ error: `Error ${res.status}` }));
  if (res.status === 401 && path !== "login") { location.href = "/login"; }
  if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`);
  return json as T;
}

/** Consulta periódica que se detiene cuando la pestaña no está visible. */
export function usePoll<T>(path: string | null, ms: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const current = useRef(path);
  current.current = path;
  const refresh = useCallback(async () => {
    if (!path) return;
    try {
      const d = await call<T>(path);
      if (current.current === path) { setData(d); setError(""); }
    } catch (e) { if (current.current === path) setError((e as Error).message); }
  }, [path]);
  useEffect(() => {
    setData(null);
    void refresh();
    const tick = () => { if (!document.hidden) void refresh(); };
    const t = ms ? setInterval(tick, ms) : undefined;
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [refresh, ms]);
  return { data, error, refresh };
}
