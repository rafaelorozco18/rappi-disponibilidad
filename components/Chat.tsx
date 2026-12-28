"use client";
import { useEffect, useRef, useState } from "react";
import type { Filter } from "@/lib/metrics";

type Msg = { role: "user" | "model"; text: string };
const SUGGESTED = ["¿Cuál fue la caída más grave y cuánto duró?", "¿A qué hora hay más tiendas visibles?", "¿Qué día estuvo peor frente a lo normal?"];

export default function Chat({ filter }: { filter: Filter }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs, busy, error]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", text: q.trim() }];
    setMsgs(next); setText(""); setError(""); setBusy(true);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next.slice(-9), filter }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo responder. Intenta de nuevo.");
      setMsgs([...next, { role: "model", text: data.text }]);
    } catch (e) {
      setMsgs(msgs); setText(q); // devuelve la pregunta al campo para reintentar
      setError(e instanceof TypeError ? "Sin conexión con el servidor. Intenta de nuevo." : (e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <aside className="flex h-[600px] min-w-0 flex-col rounded-lg border border-line bg-white xl:sticky xl:top-6 xl:h-[calc(100dvh-3rem)] xl:max-h-[860px]" aria-label="Asistente de datos">
      <div className="border-b border-line p-4">
        <h2 className="font-semibold">Pregúntale a los datos</h2>
        <p className="mt-0.5 text-xs text-mute">Responde con las mismas cifras del dashboard y tiene en cuenta tus filtros.</p>
      </div>
      <div ref={box} className="flex-1 space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
        {msgs.map((m, i) => (
          <p key={i} className={`w-fit max-w-[90%] rounded-lg px-3 py-2 break-words whitespace-pre-wrap ${m.role === "user" ? "ml-auto bg-serie text-white" : "bg-paper"}`}>{m.text}</p>
        ))}
        {busy && <p className="text-mute">Consultando los datos…</p>}
        {error && <p role="alert" className="rounded-lg border border-alert/40 px-3 py-2 text-alert">{error}</p>}
        {!msgs.length && !busy && (
          <div className="grid gap-2">
            {SUGGESTED.map((q) => <button key={q} onClick={() => ask(q)} className="cursor-pointer rounded-lg border border-line px-3 py-2.5 text-left hover:border-serie hover:text-serie">{q}</button>)}
          </div>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex gap-2 border-t border-line p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label="Tu pregunta" placeholder="Escribe tu pregunta" className="h-11 min-w-0 flex-1 rounded-md border border-[#b9c2cd] px-3 text-base placeholder:text-mute sm:text-sm" />
        <button disabled={busy || !text.trim()} className="h-11 cursor-pointer rounded-md bg-serie px-4 text-sm font-medium text-white disabled:cursor-default disabled:opacity-50">Enviar</button>
      </form>
    </aside>
  );
}
