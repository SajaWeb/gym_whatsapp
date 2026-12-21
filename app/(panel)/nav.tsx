"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Provider } from "../../lib/providers.ts";
import { call, usePoll } from "../client.ts";
export type Status = {
  alive: boolean; status: string; me: string | null; detail: string | null; waiting: boolean; qr: string | null;
  assistantOn: boolean; provider: Provider; aiKey: boolean; googleEmail: string | null;
};
const LINKS = [["/", "Conversaciones"], ["/citas", "Citas"], ["/asistente", "Asistente"], ["/conexiones", "Conexiones"], ["/probar", "Probar"]] as const;
export function Nav() {
  const path = usePathname();
  const { data } = usePoll<Status>("status", 20_000);
  const ok = data?.status === "open";
  return (
    <nav aria-label="Principal">
      <strong className="brand">Recepción</strong>
      <div className="links">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</div>
      <div className="nav-foot">
        {data && <>
          <span className={`dot ${ok ? "on" : "off"}`}>WhatsApp {ok ? "conectado" : "desconectado"}</span>
          <span className={`dot ${data.assistantOn ? "on" : "off"}`}>IA {data.assistantOn ? "encendida" : "apagada"}</span>
        </>}
        <button className="link" onClick={() => call("logout", "POST").then(() => { location.href = "/login"; })}>Cerrar sesión</button>
      </div>
    </nav>
  );
}
