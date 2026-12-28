import test from "node:test";
import assert from "node:assert/strict";
import { staggered } from "../lib/race.ts";

const after = (ms: number, value: string) => (signal: AbortSignal) =>
  new Promise<string>((ok, no) => { const t = setTimeout(() => ok(value), ms); signal.addEventListener("abort", () => { clearTimeout(t); no(new Error("cancelado")); }); });
const broken = () => Promise.reject(new Error("503"));

test("si el primero responde a tiempo, no se lanza el segundo", async () => {
  let second = false;
  assert.equal(await staggered([after(5, "a"), () => { second = true; return after(1, "b")(new AbortController().signal); }], 60, 500), "a");
  assert.equal(second, false);
});
test("si el primero se cuelga, gana el siguiente", async () => {
  assert.equal(await staggered([after(5000, "a"), after(5, "b")], 20, 500), "b");
});
test("si uno falla, pasa al siguiente sin esperar", async () => {
  const t = Date.now();
  assert.equal(await staggered([broken, after(5, "b")], 2000, 5000), "b");
  assert.ok(Date.now() - t < 1000);
});
test("si todos fallan o se agota el tiempo, devuelve null", async () => {
  assert.equal(await staggered([broken, broken], 20, 500), null);
  assert.equal(await staggered([after(5000, "a")], 20, 50), null);
});
