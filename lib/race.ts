/**
 * Lanza el primer intento; si tarda más de `wait` ms o falla, lanza el siguiente sin cancelar el anterior.
 * Gana la primera respuesta válida y las demás se cancelan. Evita esperar a una petición colgada.
 */
export function staggered<T>(attempts: ((signal: AbortSignal) => Promise<T>)[], wait: number, limit: number): Promise<T | null> {
  return new Promise((resolve) => {
    const abort = new AbortController();
    let next = 0, failed = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T | null) => { clearTimeout(timer); clearTimeout(end); resolve(value); abort.abort(); };
    const end = setTimeout(() => finish(null), limit);
    const launch = () => {
      clearTimeout(timer);
      if (next >= attempts.length) return;
      const attempt = attempts[next++];
      if (next < attempts.length) timer = setTimeout(launch, wait);
      attempt(abort.signal).then(finish, () => {
        if (abort.signal.aborted) return;
        if (++failed === attempts.length) finish(null);
        else launch();
      });
    };
    launch();
  });
}
