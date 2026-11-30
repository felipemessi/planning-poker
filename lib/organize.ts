import type { ViewItem } from "./types";

export type GroupBy = "none" | "type" | "parent";
export type SortBy = "manual" | "key-asc" | "key-desc";

export interface Group {
  label: string | null;
  items: { item: ViewItem; index: number }[]; // index = posição original (prioridade)
}

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

const keyOf = (i: ViewItem) => i.key ?? "￿" + i.title; // sem chave vai para o fim

export function organize(items: ViewItem[], groupBy: GroupBy, sortBy: SortBy): Group[] {
  const list = items.map((item, index) => ({ item, index }));
  if (sortBy !== "manual") {
    const dir = sortBy === "key-asc" ? 1 : -1;
    list.sort((a, b) => {
      // itens sem chave ficam sempre no fim, em qualquer direção
      if (!a.item.key || !b.item.key) return a.item.key ? -1 : b.item.key ? 1 : 0;
      return dir * collator.compare(a.item.key, b.item.key);
    });
  }
  if (groupBy === "none") return [{ label: null, items: list }];

  const labelOf = (i: ViewItem) =>
    groupBy === "type"
      ? (i.type ?? "Sem tipo")
      : i.parent
        ? [i.parent.key, i.parent.title].filter(Boolean).join(" – ")
        : "Sem pai";
  const empty = groupBy === "type" ? "Sem tipo" : "Sem pai";

  const map = new Map<string, Group>();
  for (const e of list) {
    const l = labelOf(e.item);
    if (!map.has(l)) map.set(l, { label: l, items: [] });
    map.get(l)!.items.push(e);
  }
  return [...map.values()].sort((a, b) => {
    if (a.label === empty) return 1;
    if (b.label === empty) return -1;
    const dir = sortBy === "key-desc" ? -1 : 1;
    return dir * collator.compare(a.label!, b.label!);
  });
}
