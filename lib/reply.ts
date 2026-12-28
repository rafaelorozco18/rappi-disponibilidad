import { days } from "./data.ts";
import { fullFilter, type Filter } from "./metrics.ts";

/** Lo que el agente puede hacer con el dashboard: moverlo, proponer una vista o sólo responder. */
export type Reply = { text: string; view: Filter | null; apply: boolean };

const isHour = (h: unknown): h is number => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;

export function validFilter(f: Partial<Filter> | null | undefined): Filter | null {
  const dates = days.map((d) => d.date);
  if (!f || !dates.includes(f.from!) || !dates.includes(f.to!) || f.from! > f.to!) return null;
  if (!isHour(f.hourFrom) || !isHour(f.hourTo) || f.hourFrom > f.hourTo) return null;
  return { from: f.from!, to: f.to!, hourFrom: f.hourFrom, hourTo: f.hourTo };
}
export const cleanFilter = (f: Partial<Filter> | undefined): Filter => validFilter(f) ?? fullFilter(days);

/** Formato obligatorio de la respuesta de Gemini: texto más una acción opcional sobre el dashboard. */
export const REPLY_SCHEMA = {
  type: "OBJECT",
  properties: {
    respuesta: { type: "STRING" },
    accion: { type: "STRING", enum: ["ninguna", "sugerir", "mostrar"] },
    desde: { type: "STRING", description: "Fecha inicial, AAAA-MM-DD" },
    hasta: { type: "STRING", description: "Fecha final, AAAA-MM-DD" },
    horaDesde: { type: "INTEGER", description: "0 a 23" },
    horaHasta: { type: "INTEGER", description: "0 a 23, inclusiva" },
  },
  required: ["respuesta", "accion"],
  propertyOrdering: ["respuesta", "accion", "desde", "hasta", "horaDesde", "horaHasta"],
};

/** El dashboard sólo se mueve solo si la persona lo pidió; si no, la vista queda como botón. */
export function asksToMove(question: string): boolean {
  const q = question.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b((?<!\bla )muestra(me|nos)?|mostrar(me)?|muestren|filtra(r|me)?|llevame|lleva|enfoca(r|te)?|ensena(me)?|quita(r)?|limpia(r)?|quiero ver|dejame ver|ve al?|ir a|abre|show|zoom|acerca(te)?)\b/.test(q);
}

/** El modelo propone, el servidor valida: una vista fuera de la muestra se descarta. */
export function parseReply(raw: string): Reply | null {
  let r: Record<string, unknown>;
  try { r = JSON.parse(raw); } catch { return null; }
  const text = typeof r?.respuesta === "string" ? r.respuesta.replaceAll("**", "").trim() : "";
  if (!text) return null;
  const view = r.accion === "ninguna" ? null
    : validFilter({ from: r.desde as string, to: r.hasta as string, hourFrom: r.horaDesde as number, hourTo: r.horaHasta as number });
  return { text, view, apply: r.accion === "mostrar" && view != null };
}
