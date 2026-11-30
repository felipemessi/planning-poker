import { describe, expect, it } from "vitest";
import { organize } from "@/lib/organize";
import { pointsOf } from "@/lib/points";

const it_ = (key: string | undefined, type?: string, parentKey?: string, extra: any = {}) =>
  ({ id: key ?? "x", key, title: key ?? "sem chave", description: "", status: "pending", type, ...(parentKey ? { parent: { key: parentKey, title: "P" } } : {}), ...extra }) as any;

const items = [it_("EDP-10", "Story", "E-1"), it_("EDP-2", "Bug"), it_("EDP-1", "Story", "E-2"), it_(undefined, "Task")];
const keys = (g: any) => g.items.map((x: any) => x.item.key);

describe("organize", () => {
  it("sem grupo e prioridade preserva a ordem original", () => {
    const [g] = organize(items, "none", "manual");
    expect(keys(g)).toEqual(["EDP-10", "EDP-2", "EDP-1", undefined]);
    expect(g.label).toBeNull();
  });
  it("ordena por key crescente/decrescente de forma natural (2 < 10), sem chave por último", () => {
    expect(keys(organize(items, "none", "key-asc")[0])).toEqual(["EDP-1", "EDP-2", "EDP-10", undefined]);
    expect(keys(organize(items, "none", "key-desc")[0]).slice(0, 3)).toEqual(["EDP-10", "EDP-2", "EDP-1"]);
  });
  it("agrupa por tipo e mantém índice original", () => {
    const g = organize(items, "type", "key-asc");
    expect(g.map((x) => x.label)).toEqual(["Bug", "Story", "Task"]);
    expect(keys(g[1])).toEqual(["EDP-1", "EDP-10"]);
    expect(g[1].items[1].index).toBe(0);
  });
  it("agrupa por pai com 'Sem pai' no fim", () => {
    const g = organize(items, "parent", "manual");
    expect(g.map((x) => x.label)).toEqual(["E-1 – P", "E-2 – P", "Sem pai"]);
    expect(g[2].items).toHaveLength(2);
  });
});

describe("pointsOf", () => {
  it("usa estimativa numérica, senão mediana, senão null", () => {
    expect(pointsOf(it_("A", undefined, undefined, { estimate: "5" }))).toBe(5);
    expect(pointsOf(it_("A", undefined, undefined, { estimate: "M", result: { median: 3 } }))).toBe(3);
    expect(pointsOf(it_("A", undefined, undefined, { result: { median: 2.5 } }))).toBe(2.5);
    expect(pointsOf(it_("A"))).toBeNull();
  });
});
