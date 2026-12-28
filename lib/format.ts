export const millions = (n: number | null | undefined) =>
  n == null ? "s/d" : n >= 1e6 ? `${(n / 1e6).toFixed(2).replace(".", ",")} M` : n >= 1e3 ? `${Math.round(n / 1e3)} mil` : String(Math.round(n));
export const pct = (n: number | null | undefined, digits = 1) => (n == null ? "s/d" : `${(n * 100).toFixed(digits).replace(".", ",")} %`);
