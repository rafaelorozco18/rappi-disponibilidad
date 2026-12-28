import { buildContext, plainSummary, SYSTEM, viewLine } from "@/lib/context";
import { staggered } from "@/lib/race";
import { asksToMove, cleanFilter, parseReply, REPLY_SCHEMA } from "@/lib/reply";

export const maxDuration = 60;
// En orden: el siguiente se lanza en paralelo si el anterior falla o no contesta en 3 s. Los "lite" van primero porque
// respondieron rápido y de forma estable en la capa gratuita; el 3.8, más nuevo, daba 503 y demoras.
const MODELS = [...new Set([process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"])];
const cooldown = new Map<string, number>(); // modelo -> hasta cuándo saltarlo si se quedó sin cuota (429)
const fail = (error: string, status: number) => Response.json({ error }, { status });

// Freno básico por IP para cuidar la cuota gratuita (en memoria: cada instancia lleva su cuenta).
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.size > 1000) hits.clear();
  hits.set(ip, [...recent, now]);
  return recent.length >= 12;
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fail("El asistente no está configurado: falta GEMINI_API_KEY en el servidor.", 503);
  if (limited(req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local")) return fail("Muchas preguntas seguidas. Espera un minuto.", 429);

  const body = await req.json().catch(() => null);
  const messages = body?.messages;
  const valid = Array.isArray(messages) && messages.length > 0 && messages.length <= 9 && messages.at(-1)?.role === "user" &&
    messages.every((m) => (m?.role === "user" || m?.role === "model") && typeof m.text === "string" && m.text.length > 0 && m.text.length <= 20_000);
  if (!valid || messages.at(-1).text.length > 500) return fail("Pregunta no válida (máximo 500 caracteres).", 400);

  // Se miran las últimas preguntas para que "¿y ese día a las 5?" conserve la fecha.
  const recent = messages.filter((m: { role: string }) => m.role === "user").slice(-2).map((m: { text: string }) => m.text).join("\n");
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: `${SYSTEM}\n\nDATOS\n${buildContext(recent, cleanFilter(body.filter))}` }] },
    contents: messages.map((m: { role: string; text: string }) => ({ role: m.role, parts: [{ text: m.text.slice(0, 4000) }] })),
    generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: "low" }, responseMimeType: "application/json", responseSchema: REPLY_SCHEMA }, // incluye los tokens de razonamiento del modelo
  });

  const attempt = (model: string) => async (signal: AbortSignal) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: payload, signal,
    });
    if (!res.ok) {
      console.error("Gemini", model, res.status, (await res.text()).slice(0, 300));
      if (res.status === 429) cooldown.set(model, Date.now() + 60_000);
      throw new Error(String(res.status));
    }
    const data = await res.json();
    const raw = (data.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
    const reply = parseReply(raw);
    if (!reply) { console.error("Gemini", model, "respuesta no válida", data.candidates?.[0]?.finishReason); throw new Error("formato"); }
    return { ...reply, model };
  };

  const ready = MODELS.filter((m) => (cooldown.get(m) ?? 0) < Date.now());
  const order = ready.length ? ready : MODELS;
  // Al final se repite el primero: una petición nueva suele responder aunque la anterior siga colgada.
  const reply = await staggered([...order, order[0]].map(attempt), 3_000, 20_000);
  if (reply) {
    const apply = reply.apply && asksToMove(messages.at(-1).text);
    // Las cifras de la vista nueva las calcula el código, no el modelo.
    return Response.json({ ...reply, apply, text: apply ? `${reply.text}\n\n${viewLine(reply.view!)}` : reply.text });
  }
  // Último recurso: cifras calculadas por el código, dejando claro que no es una respuesta de la IA.
  return Response.json({ text: plainSummary(cleanFilter(body.filter)), view: null, apply: false, model: "sin-ia" });
}
