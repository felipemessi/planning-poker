import { describe, expect, it } from "vitest";
import { stats } from "@/lib/stats";

describe("stats", () => {
  it("calcula média e mediana (quantidade ímpar)", () => {
    expect(stats(["1", "3", "8"])).toEqual({ average: 4, median: 3 });
  });
  it("mediana com quantidade par é a média dos dois centrais", () => {
    expect(stats(["1", "2", "3", "10"])).toEqual({ average: 4, median: 2.5 });
  });
  it("ignora valores não numéricos (?, ☕)", () => {
    expect(stats(["5", "?", "☕", "3"])).toEqual({ average: 4, median: 4 });
  });
  it("sem valores numéricos retorna null", () => {
    expect(stats(["?", "PP"])).toEqual({ average: null, median: null });
    expect(stats([])).toEqual({ average: null, median: null });
  });
  it("arredonda a média em 2 casas e aceita vírgula decimal", () => {
    expect(stats(["1", "1", "2"]).average).toBe(1.33);
    expect(stats(["0,5", "1,5"]).average).toBe(1);
  });
});
