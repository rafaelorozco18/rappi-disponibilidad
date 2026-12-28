import test from "node:test";
import assert from "node:assert/strict";
import { asksToMove, parseReply } from "../lib/reply.ts";

const ok = { respuesta: "Listo", accion: "mostrar", desde: "2026-02-10", hasta: "2026-02-10", horaDesde: 13, horaHasta: 18 };
test("el agente puede mover el dashboard con una vista válida", () => {
  assert.deepEqual(parseReply(JSON.stringify(ok)), { text: "Listo", view: { from: "2026-02-10", to: "2026-02-10", hourFrom: 13, hourTo: 18 }, apply: true });
  assert.equal(parseReply(JSON.stringify({ ...ok, accion: "sugerir" }))!.apply, false);
});
test("una vista inventada se descarta, pero se conserva la respuesta", () => {
  for (const bad of [{ desde: "2026-03-10" }, { horaHasta: 40 }, { horaDesde: 20 }, { hasta: undefined }])
    assert.deepEqual(parseReply(JSON.stringify({ ...ok, ...bad })), { text: "Listo", view: null, apply: false });
  assert.equal(parseReply(JSON.stringify({ ...ok, accion: "ninguna" }))!.view, null);
});
test("sólo mueve el dashboard cuando se lo piden", () => {
  for (const q of ["Muéstrame la caída más grave", "Filtra el viernes", "Llévame al 8", "Quita los filtros"]) assert.equal(asksToMove(q), true, q);
  for (const q of ["¿Hubo caídas el 6 de febrero?", "¿A qué hora hay más tiendas?", "¿Qué dice la muestra?"]) assert.equal(asksToMove(q), false, q);
});
test("una respuesta con formato roto no llega al usuario", () => {
  assert.equal(parseReply("hola"), null);
  assert.equal(parseReply("null"), null);
  assert.equal(parseReply('{"respuesta":""}'), null);
});
