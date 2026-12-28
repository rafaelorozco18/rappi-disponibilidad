import test from "node:test";
import assert from "node:assert/strict";
import { buildContext, mentionedDates, mentionedTimes } from "../lib/context.ts";
import { fullFilter } from "../lib/metrics.ts";
import { days } from "../lib/data.ts";

test("reconoce fechas en lenguaje natural", () => {
  assert.deepEqual(mentionedDates("¿Qué pasó el 10 de febrero?"), ["2026-02-10"]);
  assert.deepEqual(mentionedDates("compara el 5 y el 8 feb"), ["2026-02-05", "2026-02-08"]);
  assert.deepEqual(mentionedDates("¿cómo estuvieron los lunes? el lunes"), ["2026-02-02", "2026-02-09"]);
  assert.deepEqual(mentionedDates("¿Cuál es el promedio?"), []);
  assert.deepEqual(mentionedDates("compara del 3 al 5 de febrero"), ["2026-02-03", "2026-02-04", "2026-02-05"]);
  assert.deepEqual(mentionedDates("promedio entre el 3 y el 5"), ["2026-02-03", "2026-02-04", "2026-02-05"]);
  assert.deepEqual(mentionedDates("compara el 5 y el 8"), ["2026-02-05", "2026-02-08"]);
  assert.deepEqual(mentionedDates("¿y el 10 de marzo?"), []);
});
test("reconoce horas", () => {
  assert.deepEqual(mentionedTimes("el 10 de febrero a las 4 de la tarde"), [960]);
  assert.deepEqual(mentionedTimes("el 8 a las 7:30 pm"), [1170]);
  assert.deepEqual(mentionedTimes("a las 16:18"), [978]);
  assert.deepEqual(mentionedTimes("a las 4"), [240, 960]);
  assert.deepEqual(mentionedTimes("¿qué pasó el 10 de febrero?"), []);
});
test("el contexto lleva el valor del minuto, no el promedio de la hora", () => {
  const c = buildContext("tiendas el 10 de febrero a las 4 de la tarde", fullFilter(days));
  assert.match(c, /16:00 = 2\.008\.519/);
  assert.match(buildContext("el 8 de febrero a las 7:30 pm", fullFilter(days)), /19:30 = sin medición/);
});
