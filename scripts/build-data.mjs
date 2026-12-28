// Convierte los CSV originales (data/raw) en una serie compacta de 1 valor por minuto.
// Uso: npm run data
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "data/raw/x";
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const points = new Map(); // "2026-02-11 13:59:40" -> valor (elimina los solapes entre archivos)
let raw = 0;
const files = readdirSync(dir).filter((f) => f.endsWith(".csv"));

for (const f of files) {
  const [head, row] = readFileSync(join(dir, f), "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/)
    .map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "")));
  if (row[1] !== "synthetic_monitoring_visible_stores") throw new Error(`Métrica inesperada en ${f}: ${row[1]}`);
  for (let i = 4; i < head.length; i++) {
    const m = head[i].match(/^\w+ (\w+) (\d+) (\d+) ([\d:]+) GMT-0500/);
    const v = Number(row[i]);
    if (!m || row[i] === "" || !Number.isFinite(v)) throw new Error(`Dato inválido en ${f}: ${head[i]} = ${row[i]}`);
    const key = `${m[3]}-${String(MONTHS[m[1]]).padStart(2, "0")}-${m[2]} ${m[4]}`;
    if (points.has(key) && points.get(key) !== v) throw new Error(`Solape con valores distintos: ${key}`);
    points.set(key, v);
    raw++;
  }
}

const acc = {}; // fecha -> minuto -> [suma, n]
for (const [key, v] of points) {
  const [date, time] = key.split(" ");
  const [h, m] = time.split(":").map(Number);
  const cell = ((acc[date] ??= {})[h * 60 + m] ??= [0, 0]);
  cell[0] += v;
  cell[1]++;
}
const dates = Object.keys(acc).sort();
const days = dates.map((date) => ({
  date,
  // null = no hay medición en ese minuto (hueco), nunca se rellena con 0
  values: Array.from({ length: 1440 }, (_, m) => (acc[date][m] ? Math.round(acc[date][m][0] / acc[date][m][1]) : null)),
}));
const keys = [...points.keys()].sort();
const meta = { files: files.length, rawPoints: raw, uniquePoints: points.size, first: keys[0], last: keys.at(-1) };
writeFileSync("data/series.json", JSON.stringify({ meta, days }));
console.log(meta);
