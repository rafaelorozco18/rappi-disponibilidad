import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyze, fullFilter, summarize, type Day } from "../lib/metrics.ts";

const flat = (date: string, edit: (m: number) => number | null = () => 1_000_000): Day => ({ date, values: Array.from({ length: 1440 }, (_, m) => edit(m)) });
const others = ["2026-02-02", "2026-02-03", "2026-02-04"].map((d) => flat(d));

test("detecta una caída y mide inicio, duración y profundidad", () => {
  const a = analyze([flat("2026-02-01", (m) => (m >= 600 && m < 610 ? 500_000 : 1_000_000)), ...others]);
  assert.equal(a.drops.length, 1);
  assert.deepEqual([a.drops[0].start, a.drops[0].end, a.drops[0].minutes, a.drops[0].depth], [600, 609, 10, 0.5]);
});
test("un hueco no es una caída y sí resta cobertura", () => {
  const a = analyze([flat("2026-02-01", (m) => (m >= 600 && m < 660 ? null : 1_000_000)), ...others]);
  const s = summarize(a, { from: "2026-02-01", to: "2026-02-01", hourFrom: 0, hourTo: 23 });
  assert.equal(a.drops.length, 0);
  assert.deepEqual(s.gaps, [{ date: "2026-02-01", start: 600, end: 659, minutes: 60 }]);
  assert.equal(s.kpis.coverage, 1380 / 1440);
  assert.equal(s.kpis.average, 1_000_000);
});
test("un día flojo de principio a fin baja el índice, pero no es una caída", () => {
  const a = analyze([flat("2026-02-01", () => 700_000), ...others]);
  assert.equal(a.drops.length, 0);
  assert.equal(summarize(a, { from: "2026-02-01", to: "2026-02-01", hourFrom: 0, hourTo: 23 }).kpis.index, 0.7);
});
test("datos reales: cifras de referencia y filtros", () => {
  const { days } = JSON.parse(readFileSync("data/series.json", "utf8"));
  const a = analyze(days), s = summarize(a, fullFilter(days));
  assert.equal(days.length, 11);
  assert.equal(s.drops.length, 4);
  assert.deepEqual([s.drops[0].date, s.drops[0].minutes], ["2026-02-10", 77]);
  const early = summarize(a, { ...fullFilter(days), hourFrom: 3, hourTo: 8 });
  assert.equal(early.kpis.evaluated, 0); // de madrugada no se evalúa: no se puede afirmar "0 caídas"
  const f = summarize(a, { from: "2026-02-08", to: "2026-02-08", hourFrom: 18, hourTo: 19 });
  assert.equal(f.drops.length, 1);
  assert.ok(f.rows.every((r) => r.date === "2026-02-08" && r.hour >= 18 && r.hour <= 19));
});
