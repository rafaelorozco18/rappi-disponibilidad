"use client";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { analysis, days } from "@/lib/data";
import { clock, dayLabel, WEEKDAYS, type Filter, type Summary } from "@/lib/metrics";
import { millions, pct } from "@/lib/format";

const BLUE = "#2563b8", ALERT = "#c43a06", GRID = "#e6eaef", MUTE = "#5a6575";
const short = (v: number) => (v >= 1e6 ? `${String(+(v / 1e6).toFixed(1)).replace(".", ",")} M` : millions(v));
const axis = { tick: { fill: MUTE, fontSize: 12 }, tickLine: false, axisLine: { stroke: GRID } } as const;

function Tip({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold">{title}</p>
      {rows.map(([k, v]) => <p key={k} className="flex justify-between gap-4"><span className="text-mute">{k}</span><span>{v}</span></p>)}
    </div>
  );
}

export function Timeline({ filter, summary }: { filter: Filter; summary: Summary }) {
  const picked = days.map((d, i) => ({ d, i })).filter(({ d }) => d.date >= filter.from && d.date <= filter.to);
  const base = picked[0]?.i ?? 0;
  const step = picked.length > 4 ? 10 : picked.length > 1 ? 5 : 1; // minutos por punto
  const x = (date: string, m: number) => (days.findIndex((d) => d.date === date) - base) * 1440 + m;
  const data: { x: number; real: number | null; expected: number | null }[] = [];
  for (const { d, i } of picked)
    for (let m = filter.hourFrom * 60; m <= filter.hourTo * 60 + 59; m += step) {
      const mean = (src: (number | null)[]) => {
        const v = src.slice(m, m + step).filter((n) => n != null) as number[];
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const real = mean(d.values);
      data.push({ x: (i - base) * 1440 + m, real, expected: real == null ? null : mean(analysis.expected[i]) });
    }
  const single = picked.length === 1;
  const domain = single ? [filter.hourFrom * 60, filter.hourTo * 60 + 60] : [0, picked.length * 1440];
  const span = filter.hourTo - filter.hourFrom + 1;
  const every = span > 12 ? 3 : span > 6 ? 2 : 1;
  const ticks = single
    ? Array.from({ length: Math.floor(span / every) + 1 }, (_, k) => (filter.hourFrom + k * every) * 60)
    : picked.map((_, k) => k * 1440 + 720);
  const label = (v: number) => (single ? clock(v) : dayLabel(days[base + Math.floor(v / 1440)]?.date ?? days[0].date));
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis {...axis} dataKey="x" type="number" domain={domain} ticks={ticks} tickFormatter={label} minTickGap={12} />
        <YAxis {...axis} axisLine={false} width={58} tickFormatter={short} />
        {summary.gaps.map((g) => (
          <ReferenceArea key={`g${g.date}${g.start}`} x1={x(g.date, g.start)} x2={x(g.date, g.end + 1)} fill="#c3cad3" fillOpacity={0.45} ifOverflow="hidden" />
        ))}
        {summary.drops.map((d) => (
          <ReferenceArea key={`d${d.date}${d.start}`} x1={x(d.date, d.start)} x2={x(d.date, d.end + 1)} fill={ALERT} fillOpacity={0.22} stroke={ALERT} strokeOpacity={0.6} ifOverflow="hidden" />
        ))}
        <Line dataKey="expected" stroke="#7c8796" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls={false} />
        <Line dataKey="real" stroke={BLUE} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
        <Tooltip filterNull={false} content={({ active, payload }) => {
          const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
          if (!active || !p) return null;
          const date = days[base + Math.floor(p.x / 1440)].date;
          return <Tip title={`${dayLabel(date)}, ${clock(p.x % 1440)}`} rows={[["Visibles", p.real == null ? "sin datos" : millions(p.real)], ["Esperado", millions(p.expected)], ["Índice", p.real != null && p.expected ? pct(p.real / p.expected) : "s/d"]]} />;
        }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function DayBars({ summary }: { summary: Summary }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={summary.byDay} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis {...axis} dataKey="date" tickFormatter={dayLabel} minTickGap={4} />
        <YAxis {...axis} axisLine={false} width={48} domain={[0, 1.25]} ticks={[0, 0.25, 0.5, 0.75, 1, 1.25]} tickFormatter={(v) => `${Math.round(v * 100)} %`} />
        <Tooltip filterNull={false} cursor={{ fill: "#eef2f6" }} content={({ active, payload }) => {
          const p = payload?.[0]?.payload as Summary["byDay"][number] | undefined;
          return active && p ? <Tip title={dayLabel(p.date)} rows={[["Índice", pct(p.index)], ["Promedio", millions(p.avg)], ["Minutos medidos", String(p.minutes)]]} /> : null;
        }} />
        <Bar dataKey="index" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
          {summary.byDay.map((d) => <Cell key={d.date} fill={d.index != null && d.index < 0.9 ? ALERT : BLUE} />)}
        </Bar>
        <ReferenceLine y={1} stroke="#17202e" strokeDasharray="4 3" />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function HourBars({ summary }: { summary: Summary }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={summary.byHour} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis {...axis} dataKey="hour" tickFormatter={(h) => `${h} h`} interval={summary.byHour.length > 12 ? 2 : 0} />
        <YAxis {...axis} axisLine={false} width={58} tickFormatter={short} />
        <Tooltip filterNull={false} cursor={{ fill: "#eef2f6" }} content={({ active, payload }) => {
          const p = payload?.[0]?.payload as Summary["byHour"][number] | undefined;
          return active && p ? <Tip title={`${clock(p.hour * 60)} a ${clock(p.hour * 60 + 59)}`} rows={p.avg == null ? [["Medición", "sin datos"]] : [["Promedio", millions(p.avg)], ["Día más bajo", millions(p.low)], ["Día más alto", millions(p.high)], ["Días medidos", String(p.days)]]} /> : null;
        }} />
        <Bar dataKey="avg" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Heatmap({ summary, filter }: { summary: Summary; filter: Filter }) {
  const hours = Array.from({ length: filter.hourTo - filter.hourFrom + 1 }, (_, i) => filter.hourFrom + i);
  const max = Math.max(1, ...summary.heat.flat().map((c) => c.avg ?? 0));
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Mapa de calor por día de la semana y hora">
      <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-0.5 text-xs">
        <thead><tr><th className="w-10" />{hours.map((h) => <th key={h} className="font-normal text-mute">{h}</th>)}</tr></thead>
        <tbody>
          {summary.heat.map((row, w) => (
            <tr key={w}>
              <th className="text-left font-medium">{WEEKDAYS[w]}</th>
              {hours.map((h) => {
                const c = row[h];
                const text = `${WEEKDAYS[w]} ${clock(h * 60)}: ${c.avg == null ? "sin datos" : `${millions(c.avg)} (${c.days} ${c.days === 1 ? "día" : "días"})`}`;
                return (
                  <td key={h} title={text} aria-label={text} className="h-8 rounded-[3px] hover:outline-2 hover:outline-ink"
                    style={{ background: c.avg == null ? "repeating-linear-gradient(45deg,#e3e7ec 0 3px,#f5f7f9 3px 6px)" : `color-mix(in oklab, #174a91 ${Math.round((c.avg / max) * 100)}%, #e8f0fb)` }} />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mute">
        <span className="flex items-center gap-2">0 <i className="h-3 w-28 rounded-sm" style={{ background: "linear-gradient(90deg in oklab,#e8f0fb,#174a91)" }} /> {millions(max)}</span>
        <span className="flex items-center gap-2"><i className="h-3 w-5 rounded-sm" style={{ background: "repeating-linear-gradient(45deg,#cfd5dc 0 3px,#f5f7f9 3px 6px)" }} /> sin datos</span>
      </div>
    </div>
  );
}
