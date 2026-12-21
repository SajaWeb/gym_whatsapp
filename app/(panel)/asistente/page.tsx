"use client";
import { PROVIDERS } from "../../../lib/providers.ts";
import { SaveBar, useConfig } from "../use-config.tsx";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const slug = (s: string, taken: string[]) => {
  const base = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 34) || "campo";
  let k = base;
  for (let i = 2; taken.includes(k); i++) k = `${base}_${i}`;
  return k;
};

export default function Asistente() {
  const { cfg, edit, save, dirty, state } = useConfig();
  if (!cfg) return <div className="page"><p className="muted">{state.text ?? "Cargando…"}</p></div>;
  const num = (v: string) => Math.trunc(Number(v));
  return (
    <div className="page">
      <h1>Asistente</h1>
      <label className="switch big"><input type="checkbox" checked={cfg.assistant.enabled} onChange={(e) => edit((c) => { c.assistant.enabled = e.target.checked; })} />
        <span><b>Responder automáticamente</b><small>Contesta a todo el que escriba al número enlazado, menos grupos. Pruébalo antes en la sección Probar.</small></span></label>

      <section><h2>El gimnasio</h2>
        <div className="grid">
          <label>Nombre<input value={cfg.gym.name} onChange={(e) => edit((c) => { c.gym.name = e.target.value; })} /></label>
          <label>Dirección<input value={cfg.gym.address} onChange={(e) => edit((c) => { c.gym.address = e.target.value; })} /></label>
        </div>
        <label>Información general<textarea rows={6} placeholder="Precios, planes, formas de pago, parqueadero, normas…" value={cfg.gym.info} onChange={(e) => edit((c) => { c.gym.info = e.target.value; })} /></label>
      </section>

      <section><h2>Personalidad</h2>
        <div className="grid">
          <label>Nombre del asistente<input value={cfg.assistant.name} onChange={(e) => edit((c) => { c.assistant.name = e.target.value; })} /></label>
          <label>Tono<input value={cfg.assistant.tone} onChange={(e) => edit((c) => { c.assistant.tone = e.target.value; })} /></label>
        </div>
        <label>Instrucciones adicionales<textarea rows={4} placeholder="Ej.: invita siempre a agendar una clase de prueba." value={cfg.assistant.instructions} onChange={(e) => edit((c) => { c.assistant.instructions = e.target.value; })} /></label>
        <div className="grid three">
          <label>{`Modelo de ${PROVIDERS[cfg.assistant.provider].name}`}<datalist id="modelos">{PROVIDERS[cfg.assistant.provider].models.map((m) => <option key={m} value={m} />)}</datalist><input list="modelos" value={cfg.assistant.model} onChange={(e) => edit((c) => { c.assistant.model = e.target.value.trim(); })} /></label>
          <label>Espera antes de responder (s)<input type="number" min={2} max={60} value={cfg.assistant.waitSeconds} onChange={(e) => edit((c) => { c.assistant.waitSeconds = num(e.target.value); })} /></label>
          <label>Pausa si responde el equipo (min)<input type="number" min={5} max={1440} value={cfg.assistant.pauseMinutes} onChange={(e) => edit((c) => { c.assistant.pauseMinutes = num(e.target.value); })} /></label>
        </div>
      </section>

      <section><h2>Campos del cliente</h2>
        <p className="muted">Datos que la IA pide y guarda en cada conversación. Los obligatorios se exigen antes de agendar.</p>
        {cfg.fields.map((f, i) => (
          <div className="item" key={f.key}>
            <label>Campo<input value={f.label} onChange={(e) => edit((c) => { c.fields[i]!.label = e.target.value; })} /></label>
            <label className="wide">Ayuda para la IA<input value={f.help} onChange={(e) => edit((c) => { c.fields[i]!.help = e.target.value; })} /></label>
            <label className="switch"><input type="checkbox" checked={f.required} onChange={(e) => edit((c) => { c.fields[i]!.required = e.target.checked; })} />Obligatorio</label>
            <button className="link danger" aria-label={`Quitar ${f.label}`} onClick={() => edit((c) => { c.fields.splice(i, 1); })}>Quitar</button>
          </div>
        ))}
        <button onClick={() => { const label = prompt("Nombre del campo (ej.: Fecha de nacimiento)")?.trim(); if (label) edit((c) => { c.fields.push({ key: slug(label, c.fields.map((f) => f.key)), label, help: "", required: false }); }); }}>Agregar campo</button>
      </section>

      <section><h2>Servicios para agendar</h2>
        {cfg.services.map((s, i) => (
          <div className="item" key={s.id}>
            <label className="wide">Servicio<input value={s.name} onChange={(e) => edit((c) => { c.services[i]!.name = e.target.value; })} /></label>
            <label>Duración (min)<input type="number" min={10} max={480} value={s.minutes} onChange={(e) => edit((c) => { c.services[i]!.minutes = num(e.target.value); })} /></label>
            <label>Cupos por hora de inicio<input type="number" min={1} max={200} value={s.capacity} onChange={(e) => edit((c) => { c.services[i]!.capacity = num(e.target.value); })} /></label>
            <button className="link danger" aria-label={`Quitar ${s.name}`} onClick={() => edit((c) => { c.services.splice(i, 1); })}>Quitar</button>
          </div>
        ))}
        <button onClick={() => { const name = prompt("Nombre del servicio (ej.: Valoración física)")?.trim(); if (name) edit((c) => { c.services.push({ id: slug(name, c.services.map((s) => s.id)), name, minutes: 60, capacity: 1 }); }); }}>Agregar servicio</button>
        <div className="grid three">
          <label>Anticipación mínima (min)<input type="number" min={0} value={cfg.booking.minNoticeMinutes} onChange={(e) => edit((c) => { c.booking.minNoticeMinutes = num(e.target.value); })} /></label>
          <label>Agendar hasta (días)<input type="number" min={1} max={180} value={cfg.booking.maxDaysAhead} onChange={(e) => edit((c) => { c.booking.maxDaysAhead = num(e.target.value); })} /></label>
          <label>Zona horaria<input value={cfg.gym.timezone} onChange={(e) => edit((c) => { c.gym.timezone = e.target.value.trim(); })} /></label>
        </div>
      </section>

      <section><h2>Horario</h2>
        <p className="muted">Formato 24 horas. Varias franjas separadas por coma; vacío significa cerrado.</p>
        <div className="hours">{[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <label key={d}>{DAYS[d]}<input placeholder="Cerrado" value={cfg.hours[d]} onChange={(e) => edit((c) => { c.hours[d] = e.target.value; })} /></label>
        ))}</div>
      </section>
      <SaveBar dirty={dirty} state={state} save={() => void save()} />
    </div>
  );
}
