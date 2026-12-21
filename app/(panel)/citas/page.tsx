"use client";
import { usePoll } from "../../client.ts";
type Data = { connected: boolean; timezone?: string; error?: string; items: { id: string; title: string; start: string; end: string; chat: string | null }[] };
export default function Citas() {
  const { data, error } = usePoll<Data>("citas", 60_000);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CO", { timeZone: data?.timezone, ...o });
  const groups = Map.groupBy(data?.items ?? [], (e) => f({ weekday: "long", day: "numeric", month: "long" }).format(new Date(e.start)));
  return (
    <div className="page">
      <h1>Citas</h1>
      {(error || data?.error) && <p className="error">{error || data?.error}</p>}
      {!data && !error && <p className="muted">Cargando…</p>}
      {data && !data.connected && <p className="muted">Conecta Google Calendar en Conexiones para ver y crear citas.</p>}
      {data?.connected && !data.error && data.items.length === 0 && <p className="muted">No hay citas próximas.</p>}
      {[...groups].map(([day, items]) => (
        <section key={day} className="day"><h2>{day}</h2>
          <ul>{items.map((e) => <li key={e.id}>
            <time>{f({ hour: "numeric", minute: "2-digit" }).format(new Date(e.start))}</time>
            <span className="grow">{e.title}</span>{e.chat && <span className="tag">WhatsApp</span>}
          </li>)}</ul>
        </section>
      ))}
    </div>
  );
}
