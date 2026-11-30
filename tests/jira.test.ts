import { describe, expect, it } from "vitest";
import { parseJira } from "@/lib/jira";

const adf = (text: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "item a" }] }] }] },
  ],
});

describe("parseJira", () => {
  it("lê resultado de busca REST ({issues})", () => {
    const r = parseJira({ issues: [{ key: "A-1", fields: { summary: "Login", description: "texto" } }] });
    expect(r).toEqual([{ key: "A-1", title: "Login", description: "texto" }]);
  });
  it("converte descrição ADF em texto", () => {
    const r = parseJira({ key: "A-2", fields: { summary: "S", description: adf("Olá") } });
    expect(r[0].description).toContain("Olá");
    expect(r[0].description).toContain("• item a");
  });
  it("aceita array de issues e objetos simples {title, description}", () => {
    expect(parseJira([{ key: "B-1", fields: { summary: "x" } }, { title: "Manual", description: "d" }])).toHaveLength(2);
    expect(parseJira({ title: "Só um", description: "d" })[0].title).toBe("Só um");
  });
  it("ignora entradas sem título e lida com description nula", () => {
    const r = parseJira({ issues: [{ key: "C-1", fields: { summary: "ok", description: null } }, { key: "C-2", fields: {} }, null] });
    expect(r).toEqual([{ key: "C-1", title: "ok", description: "" }]);
  });
});

describe("parent", () => {
  it("extrai o parent do Jira (chave e título)", () => {
    const r = parseJira({ issues: [{ key: "A-5", fields: { summary: "Filho", parent: { key: "A-1", fields: { summary: "Épico" } } } }] });
    expect(r[0].parent).toEqual({ key: "A-1", title: "Épico" });
  });
  it("aceita parent simples (string/objeto) e omite quando ausente", () => {
    expect(parseJira([{ title: "x", parent: "P-9" }])[0].parent).toEqual({ key: "P-9" });
    expect(parseJira([{ title: "x", parent: { key: "P-1", title: "T" } }])[0].parent).toEqual({ key: "P-1", title: "T" });
    expect(parseJira([{ title: "x" }])[0]).not.toHaveProperty("parent");
  });
});
