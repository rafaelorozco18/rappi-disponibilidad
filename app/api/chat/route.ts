import { buildContext, plainSummary, SYSTEM } from "@/lib/context";
import { days } from "@/lib/data";
import { fullFilter, type Filter } from "@/lib/metrics";

export const maxDuration = 60;
// En orden: se pasa al siguiente si uno está saturado, sin cuota o tarda demasiado. Los "lite" van primero porque
// respondieron rápido y de forma estable en la capa gratuita; el 3.8, más nuevo, daba 503 y demoras.
const MODELS = [...new Set([process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"])];
const cooldown = new Map<string, number>(); // modelo -> hasta cuándo saltarlo tras un 429/503 o una demora
const fail = (error: string, status: number) => Response.json({ error }, { status });

// Freno básico por IP para cuidar la cuota gratuita (en memoria: cada instancia lleva su cuenta).
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.size > 1000) hits.clear();
  hits.set(ip, [...recent, now]);
  return recent.length >= 12;
}

function cleanFilter(f: Partial<Filter> | undefined): Filter {
  const full = fullFilter(days), dates = days.map((d) => d.date);
  const hour = (h: unknown) => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;
  const ok = f && dates.includes(f.from!) && dates.includes(f.to!) && f.from! <= f.to! && hour(f.hourFrom) && hour(f.hourTo) && f.hourFrom! <= f.hourTo!;
  return ok ? { from: f.from!, to: f.to!, hourFrom: f.hourFrom!, hourTo: f.hourTo! } : full;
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
    generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: "low" } }, // incluye los tokens de razonamiento del modelo
  });

  const ready = MODELS.filter((m) => (cooldown.get(m) ?? 0) < Date.now());
  for (const model of ready.length ? ready : MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: payload, signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) { console.error("Gemini", model, res.status, (await res.text()).slice(0, 300)); cooldown.set(model, Date.now() + (res.status === 429 ? 60_000 : 10_000)); continue; }
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("").replaceAll("**", "").trim();
      if (text) return Response.json({ text, model });
      console.error("Gemini", model, "respuesta vacía", data.candidates?.[0]?.finishReason);
    } catch (e) { console.error("Gemini", model, (e as Error).name); cooldown.set(model, Date.now() + 10_000); }
  }
  // Último recurso: cifras calculadas por el código, dejando claro que no es una respuesta de la IA.
  return Response.json({ text: plainSummary(cleanFilter(body.filter)), model: "sin-ia" });
}
