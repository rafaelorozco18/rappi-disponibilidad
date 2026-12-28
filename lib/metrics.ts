// Única fuente de verdad de las métricas: la usan el dashboard (navegador) y el chatbot (servidor),
// así los dos siempre dan las mismas cifras.

export type Day = { date: string; values: (number | null)[] };
export type Filter = { from: string; to: string; hourFrom: number; hourTo: number }; // hourTo es inclusiva
export type Drop = {
  date: string; start: number; end: number; minutes: number;
  before: number; low: number; lowAt: number; depth: number; lost: number;
};
export type Gap = { date: string; start: number; end: number; minutes: number };

export const DROP_THRESHOLD = 0.9; // cae ≥10 % frente al nivel de la hora previa
export const DROP_MIN_MINUTES = 3; // durante al menos 3 minutos
const LOOKBACK = 60; // minutos previos que definen el "nivel normal" del momento
const MIN_EXPECTED = 500_000; // al amanecer hay tan pocas que cualquier cambio sería un % enorme

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const weekday = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
export const dayLabel = (date: string) => `${WEEKDAYS[weekday(date)]} ${Number(date.slice(8))} feb`;
export const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y), i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
};
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** Curva esperada: mediana de los OTROS días en el mismo minuto (excluye el propio día para no compararlo consigo mismo). */
export function expectedCurves(days: Day[]): (number | null)[][] {
  return days.map((_, d) =>
    Array.from({ length: 1440 }, (_, m) => {
      const others = days.flatMap((o, i) => (i !== d && o.values[m] != null ? [o.values[m]!] : []));
      return others.length >= 3 ? median(others) : null;
    }),
  );
}

/** Caída anómala: el índice (real/esperado) baja ≥10 % frente a su mediana de la hora previa, por ≥3 min. */
export function findDrops(days: Day[], expected: (number | null)[][]) {
  const drops: Drop[] = [];
  // Minutos en los que sí se pudo buscar caídas. "0 caídas" sólo significa algo donde se evaluó.
  const evaluated = days.map(() => new Array<boolean>(1440).fill(false));
  days.forEach((day, d) => {
    let normal: { m: number; r: number }[] = []; // minutos sanos recientes; durante una caída se congela
    let run: { m: number; v: number; ref: number }[] = [];
    let baseline = 0;
    const close = () => {
      if (run.length >= DROP_MIN_MINUTES) {
        const low = run.reduce((a, b) => (b.v / b.ref < a.v / a.ref ? b : a));
        drops.push({
          date: day.date, start: run[0].m, end: run.at(-1)!.m, minutes: run.at(-1)!.m - run[0].m + 1,
          before: Math.round(run[0].ref), low: low.v, lowAt: low.m, depth: 1 - low.v / low.ref,
          lost: Math.round(run.reduce((s, x) => s + x.ref - x.v, 0)),
        });
      }
      run = [];
    };
    for (let m = 0; m < 1440; m++) {
      const v = day.values[m], e = expected[d][m];
      if (v == null || e == null || e < MIN_EXPECTED) { close(); continue; } // un hueco nunca cuenta como caída
      const r = v / e;
      if (!run.length) {
        normal = normal.filter((x) => m - x.m <= LOOKBACK);
        baseline = normal.length >= 20 ? median(normal.map((x) => x.r)) : 0;
      }
      evaluated[d][m] = baseline > 0;
      if (baseline && r < baseline * DROP_THRESHOLD) run.push({ m, v, ref: e * baseline });
      else { close(); normal.push({ m, r }); }
    }
    close();
  });
  return { drops: drops.sort((a, b) => b.depth - a.depth), evaluated };
}

export function analyze(days: Day[]) {
  const expected = expectedCurves(days);
  return { days, expected, ...findDrops(days, expected) };
}
export type Analysis = ReturnType<typeof analyze>;

export function fullFilter(days: Day[]): Filter {
  return { from: days[0].date, to: days.at(-1)!.date, hourFrom: 0, hourTo: 23 };
}

/** Todo lo que se ve en pantalla (y lo que recibe el chatbot) sale de aquí. */
export function summarize(a: Analysis, f: Filter) {
  const m0 = f.hourFrom * 60, m1 = f.hourTo * 60 + 59;
  const picked = a.days.map((day, i) => ({ day, exp: a.expected[i], ev: a.evaluated[i] })).filter(({ day }) => day.date >= f.from && day.date <= f.to);
  const lastDate = a.days.at(-1)!.date;
  const firstDate = a.days[0].date;
  const firstMin = a.days[0].values.findIndex((v) => v != null);
  const lastMin = a.days.at(-1)!.values.findLastIndex((v) => v != null);

  let sum = 0, n = 0, real = 0, exp = 0, slots = 0, checked = 0;
  let peak: { value: number; date: string; minute: number } | null = null;
  const gaps: Gap[] = [];
  const rows: { date: string; hour: number; avg: number; min: number; max: number; index: number | null; coverage: number }[] = [];
  const byDay = picked.map(({ day, exp: ex, ev }) => {
    let dSum = 0, dN = 0, dReal = 0, dExp = 0, gapStart = -1;
    for (let h = f.hourFrom; h <= f.hourTo; h++) {
      let hs = 0, hn = 0, hr = 0, he = 0, min = Infinity, max = -Infinity;
      for (let m = h * 60; m < h * 60 + 60; m++) {
        const v = day.values[m];
        // Antes de la primera medición y después de la última no hay "hueco": la muestra no llega ahí.
        const inSample = !(day.date === firstDate && m < firstMin) && !(day.date === lastDate && m > lastMin);
        if (inSample) slots++;
        if (v == null) { if (inSample && gapStart < 0) gapStart = m; }
        if ((v != null || !inSample) && gapStart >= 0) { gaps.push({ date: day.date, start: gapStart, end: m - 1, minutes: m - gapStart }); gapStart = -1; }
        if (v == null) continue;
        if (ev[m]) checked++;
        hs += v; hn++; min = Math.min(min, v); max = Math.max(max, v);
        if (ex[m] != null) { hr += v; he += ex[m]!; }
        if (!peak || v > peak.value) peak = { value: v, date: day.date, minute: m };
      }
      if (hn) rows.push({ date: day.date, hour: h, avg: Math.round(hs / hn), min, max, index: he ? hr / he : null, coverage: hn / 60 });
      dSum += hs; dN += hn; dReal += hr; dExp += he;
    }
    if (gapStart >= 0) gaps.push({ date: day.date, start: gapStart, end: m1, minutes: m1 - gapStart + 1 });
    sum += dSum; n += dN; real += dReal; exp += dExp;
    return { date: day.date, avg: dN ? Math.round(dSum / dN) : null, index: dExp ? dReal / dExp : null, minutes: dN };
  });

  const byHour = [];
  for (let h = f.hourFrom; h <= f.hourTo; h++) {
    const r = rows.filter((x) => x.hour === h);
    byHour.push({ hour: h, avg: r.length ? Math.round(avg(r.map((x) => x.avg))!) : null, low: r.length ? Math.min(...r.map((x) => x.avg)) : null, high: r.length ? Math.max(...r.map((x) => x.avg)) : null, days: r.length });
  }
  const heat = WEEKDAYS.map((_, w) =>
    Array.from({ length: 24 }, (_, h) => {
      const r = rows.filter((x) => x.hour === h && weekday(x.date) === w);
      return { avg: r.length ? Math.round(avg(r.map((x) => x.avg))!) : null, days: r.length };
    }),
  );
  const drops = a.drops.filter((d) => d.date >= f.from && d.date <= f.to && d.end >= m0 && d.start <= m1);
  return {
    kpis: {
      peak: peak as { value: number; date: string; minute: number } | null,
      average: n ? Math.round(sum / n) : null,
      index: exp ? real / exp : null,
      drops: drops.length,
      dropMinutes: avg(drops.map((d) => d.minutes)),
      coverage: slots ? n / slots : null,
      evaluated: n ? checked / n : 0, // parte de los minutos medidos donde se buscaron caídas
    },
    byDay, byHour, heat, rows, drops, gaps,
  };
}
export type Summary = ReturnType<typeof summarize>;
