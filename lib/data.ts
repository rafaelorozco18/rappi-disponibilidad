import series from "../data/series.json" with { type: "json" };
import { analyze, type Day } from "./metrics.ts";

export const meta = series.meta;
export const days = series.days as Day[];
export const analysis = analyze(days);
