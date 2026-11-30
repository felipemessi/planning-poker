import type { ViewItem } from "./types";

/** Pontos do item: estimativa final (se numérica), senão a mediana da votação. */
export function pointsOf(item: ViewItem): number | null {
  const n = Number((item.estimate ?? "").replace(",", "."));
  if (item.estimate && Number.isFinite(n)) return n;
  return item.result?.median ?? null;
}
