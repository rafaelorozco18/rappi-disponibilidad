"use client";
import { useMemo, useState } from "react";
import { analysis, days, meta } from "@/lib/data";
import { clock, dayLabel, fullFilter, summarize, type Filter } from "@/lib/metrics";
import { millions, pct } from "@/lib/format";
import { DayBars, Heatmap, HourBars, Timeline } from "./Charts";
import Chat from "./Chat";

const full = fullFilter(days);

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg border border-line bg-white p-4 sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mt-1 mb-4 max-w-[75ch] text-sm text-mute">{note}</p>}
      {children}
    </section>
  );
}

function Pick({ label, value, onChange, options }: { label: string; value: string | number; onChange: (v: string) => void; options: [string | number, string][] }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-mute">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-md border border-[#b9c2cd] bg-white px-2 text-sm text-ink">
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

export default function Dashboard() {
  const [filter, setFilter] = useState<Filter>(full);
  const s = useMemo(() => summarize(analysis, filter), [filter]);
  const set = (p: Partial<Filter>) => setFilter((f) => {
    const n = { ...f, ...p };
    if (n.from > n.to) { if (p.from) n.to = n.from; else n.from = n.to; }
    if (n.hourFrom > n.hourTo) { if (p.hourFrom != null) n.hourTo = n.hourFrom; else n.hourFrom = n.hourTo; }
    return n;
  });
  // El asistente puede mover los filtros: se lleva la vista al gráfico para que el cambio se note.
  const showView = (f: Filter) => {
    setFilter(f);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("indicadores")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };
  const dateOptions = days.map((d) => [d.date, dayLabel(d.date)] as [string, string]);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const filtered = JSON.stringify(filter) !== JSON.stringify(full);
  const k = s.kpis;
  const kpis: [string, string, string][] = [
    ["Pico de tiendas visibles", millions(k.peak?.value), k.peak ? `${dayLabel(k.peak.date)}, ${clock(k.peak.minute)}` : "Sin mediciones"],
    ["Promedio visible", millions(k.average), "En los minutos medidos"],
    ["Índice de disponibilidad", pct(k.index), "100 % = lo normal a esa hora"],
    ["Caídas anómalas", k.evaluated ? String(k.drops) : "No evaluable", k.evaluated ? `Se evaluó el ${pct(k.evaluated, 0)} de lo medido` : "Muy pocas tiendas o sin medición"],
    ["Duración promedio", k.dropMinutes == null ? (k.evaluated ? "Sin caídas" : "No aplica") : `${k.dropMinutes.toFixed(1).replace(".", ",")} min`, "Por caída anómala"],
    ["Cobertura de datos", pct(k.coverage), `${s.gaps.length} huecos sin medición`],
  ];
  return (
    <div className="mx-auto max-w-[1600px] p-4 sm:p-6">
      <header className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">Disponibilidad de tiendas</h1>
        <p className="mt-1 max-w-[80ch] text-sm text-mute">
          Tiendas visibles según el monitoreo, del 1 al 11 de febrero de 2026, hora de Colombia. Es un total agregado: los datos no identifican tiendas individuales.
        </p>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <main className="grid min-w-0 gap-5">
          <div className="flex flex-wrap items-end gap-3">
            <Pick label="Desde" value={filter.from} onChange={(v) => set({ from: v })} options={dateOptions} />
            <Pick label="Hasta" value={filter.to} onChange={(v) => set({ to: v })} options={dateOptions} />
            <Pick label="Desde las" value={filter.hourFrom} onChange={(v) => set({ hourFrom: +v })} options={hours.map((h) => [h, clock(h * 60)])} />
            <Pick label="Hasta las" value={filter.hourTo} onChange={(v) => set({ hourTo: +v })} options={hours.map((h) => [h, clock(h * 60 + 59)])} />
            {filtered && <button onClick={() => setFilter(full)} className="h-10 cursor-pointer rounded-md px-3 text-sm font-medium text-serie hover:bg-white">Quitar filtros</button>}
          </div>

          <dl id="indicadores" className="scroll-mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-3">
            {kpis.map(([label, value, note]) => (
              <div key={label} className="bg-white p-4">
                <dt className="text-sm text-mute">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
                <dd className="mt-0.5 text-xs text-mute">{note}</dd>
              </div>
            ))}
          </dl>

          {s.rows.length === 0 ? (
            <Card title="No hay mediciones en este periodo">
              <p className="mt-1 max-w-[75ch] text-sm text-mute">Casi todas las noches falta la medición de 00:07 a 06:10, y la muestra va del 1 de febrero a las 06:11 al 11 de febrero a las 15:00. No significa que las tiendas estuvieran caídas: no se sabe. Cambia la fecha o la franja horaria para ver datos.</p>
            </Card>
          ) : (<>
          <Card title="Tiendas visibles en el tiempo" note="Lo esperado es la mediana de los otros días en el mismo minuto.">
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mute">
              <span className="flex items-center gap-2"><i className="h-0.5 w-5 bg-serie" /> Visibles</span>
              <span className="flex items-center gap-2"><i className="w-5 border-t-2 border-dashed border-[#7c8796]" /> Esperado</span>
              <span className="flex items-center gap-2"><i className="h-3 w-5 border border-alert/60 bg-alert/20" /> Caída anómala</span>
              <span className="flex items-center gap-2"><i className="h-3 w-5 bg-[#c3cad3]/60" /> Sin datos</span>
            </div>
            <Timeline filter={filter} summary={s} />
          </Card>

          <Card title={k.evaluated ? `Caídas más graves (${s.drops.length})` : "Caídas más graves"} note="Una caída es un descenso de al menos 10 % frente al nivel de la hora previa, ajustado por la curva esperada, durante 3 minutos o más. Se buscan cuando se esperan al menos 500 mil tiendas visibles y hay 20 minutos previos para comparar: en la práctica, desde poco después de las 9:00. Se listan hasta 10, por profundidad.">
            {s.drops.length ? (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla de caídas">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-xs text-mute"><tr>{["Fecha", "Inicio y fin", "Duración", "Nivel normal", "Mínimo", "Caída", ""].map((h, i) => <th key={i} className="border-b border-line py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {s.drops.slice(0, 10).map((d) => (
                      <tr key={d.date + d.start} className="border-b border-line last:border-0">
                        <td className="py-2 pr-3">{dayLabel(d.date)}</td><td className="pr-3">{clock(d.start)} a {clock(d.end)}</td><td className="pr-3">{d.minutes} min</td>
                        <td className="pr-3">{millions(d.before)}</td><td className="pr-3">{millions(d.low)}</td><td className="pr-3 font-semibold text-alert">−{pct(d.depth)}</td>
                        <td className="text-right"><button onClick={() => setFilter({ from: d.date, to: d.date, hourFrom: Math.max(0, Math.floor(d.start / 60) - 2), hourTo: Math.min(23, Math.floor(d.end / 60) + 2) })} className="min-h-8 cursor-pointer rounded px-2 font-medium text-serie hover:bg-paper" aria-label={`Ver la caída del ${dayLabel(d.date)} a las ${clock(d.start)}`}>Ver</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm">{k.evaluated ? "No hay caídas anómalas en la parte evaluada de este periodo." : "En esta franja no se buscan caídas: hay muy pocas tiendas visibles o no hay mediciones."}</p>}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Índice por día" note="Compara cada día con lo normal a las mismas horas, así los días con medición parcial no salen perjudicados. En naranja, menos de 90 %."><DayBars summary={s} /></Card>
            <Card title="Patrón por hora" note="Promedio de tiendas visibles en cada hora del día. A las 0 h sólo hay 7 minutos medidos por día."><HourBars summary={s} /></Card>
          </div>

          <Card title="Día de la semana y hora" note="Léelo con cuidado: son 11 días, así que cada celda resume 1 o 2 días y no alcanza para afirmar un patrón semanal."><Heatmap summary={s} filter={filter} /></Card>

          <Card title="Detalle por fecha y hora" note={`${s.rows.length} horas con medición en el periodo elegido.`}>
            <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label="Detalle por hora">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="sticky top-0 bg-white text-left text-xs text-mute"><tr>{["Fecha", "Hora", "Promedio", "Mínimo", "Máximo", "Índice", "Minutos medidos"].map((h) => <th key={h} className="border-b border-line py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>{s.rows.map((r) => (
                  <tr key={r.date + r.hour} className="border-b border-line last:border-0">
                    <td className="py-1.5 pr-3">{dayLabel(r.date)}</td><td className="pr-3">{clock(r.hour * 60)}</td><td className="pr-3">{millions(r.avg)}</td><td className="pr-3">{millions(r.min)}</td><td className="pr-3">{millions(r.max)}</td><td className="pr-3">{pct(r.index)}</td><td>{Math.round(r.coverage * 60)} de 60</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </Card>
          </>)}
          <p className="text-xs text-mute">Fuente: {meta.files} archivos CSV, {meta.uniquePoints.toLocaleString("es-CO")} mediciones únicas cada 10 segundos (métrica synthetic_monitoring_visible_stores), promediadas por minuto.</p>
        </main>
        <Chat filter={filter} onView={showView} />
      </div>
    </div>
  );
}
