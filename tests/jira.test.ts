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

describe("JSON aninhado (export de sprints)", () => {
  it("encontra issues em qualquer nível e remove duplicadas", () => {
    const issue = (key: string) => ({ key, fields: { summary: key, description: null } });
    const r = parseJira({
      current_sprint: { sprint: { id: 1 }, result: { issues: [issue("A-1"), issue("A-2")] } },
      sprints_24_25: { sprints: [{ id: 2 }], result: { issues: [issue("A-2"), issue("A-3")] } },
    });
    expect(r.map((i) => i.key)).toEqual(["A-1", "A-2", "A-3"]);
  });
  it("importa o output.json real, se existir", async () => {
    const fs = await import("fs");
    if (!fs.existsSync("output.json")) return;
    const r = parseJira(JSON.parse(fs.readFileSync("output.json", "utf8")));
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((i) => i.title)).toBe(true);
  });
});

describe("tipo do item", () => {
  it("extrai issuetype.name", () => {
    expect(parseJira({ issues: [{ key: "A-1", fields: { summary: "x", issuetype: { name: "Bug" } } }] })[0].type).toBe("Bug");
    expect(parseJira([{ title: "x", type: "Story" }])[0].type).toBe("Story");
    expect(parseJira([{ title: "x" }])[0]).not.toHaveProperty("type");
  });
});
