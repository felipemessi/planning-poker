import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, fakeCookies, fakeSupabase, get, post } from "./helpers";

const fc = fakeCookies();
const fs = fakeSupabase();
vi.mock("next/headers", () => ({ cookies: async () => fc.store }));
vi.mock("@/lib/supabase", () => ({ supabase: () => fs.client }));

import { POST as create } from "@/app/api/sessions/route";
import { GET as read } from "@/app/api/sessions/[id]/route";
import { POST as act } from "@/app/api/sessions/[id]/action/route";
import { POST as auth } from "@/app/api/sessions/[id]/auth/route";

let id: string;
let fac: Record<string, string>;
const A = async (body: any, headers = {}) => {
  const r = await act(post(body, headers), ctx(id));
  return { status: r.status, ...(await r.json()) };
};
const V = async (headers = {}) => {
  const r = await read(get(headers), ctx(id));
  return { status: r.status, ...(await r.json()) };
};

async function claim(name: string) {
  const v = await V(fac);
  const p = v.participants.find((x: any) => x.name === name);
  const r = await A({ type: "claim", participantId: p.id });
  return { "x-participant-token": r.participantToken as string, pid: p.id as string };
}

beforeEach(async () => {
  fs.rows.clear();
  fc.jar.clear();
  const res = await create(post({ name: "S", password: "senha1", scores: ["1", "2", "3", "5", "?"], participants: ["Ana", "Bia", "Caio"] }));
  const j = await res.json();
  id = j.id;
  fac = { "x-facilitator-token": j.facilitatorToken };
});

describe("criação e senha", () => {
  it("exige senha com 4+ caracteres e ao menos uma pontuação", async () => {
    expect((await create(post({ scores: ["1"], password: "ab" }))).status).toBe(400);
    expect((await create(post({ scores: [], password: "abcd" }))).status).toBe(400);
  });
  it("não grava a senha em texto no banco", () => {
    expect(JSON.stringify([...fs.rows.values()])).not.toContain("senha1");
  });
  it("sem cookie a API responde 401; senha errada 403; certa libera", async () => {
    fc.jar.clear(); // outro navegador
    expect((await V()).status).toBe(401);
    expect((await A({ type: "vote", value: "1" })).status).toBe(401);
    expect((await auth(post({ password: "errada" }), ctx(id))).status).toBe(403);
    expect((await V()).status).toBe(401);
    expect((await auth(post({ password: "senha1" }), ctx(id))).status).toBe(200);
    expect((await V()).status).toBe(200);
  });
  it("sessão inexistente retorna 404", async () => {
    expect((await read(get(), ctx("nope"))).status).toBe(404);
  });
});

describe("expiração (30 dias)", () => {
  it("define expires_at ~30 dias à frente", () => {
    const row = [...fs.rows.values()][0];
    const days = (new Date(row.expires_at).getTime() - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
  });
  it("sessão expirada some (404) e é apagada", async () => {
    [...fs.rows.values()][0].expires_at = new Date(Date.now() - 1000).toISOString();
    expect((await read(get(), ctx(id))).status).toBe(404);
    expect(fs.rows.size).toBe(0);
  });
  it("criar nova sessão limpa as expiradas", async () => {
    [...fs.rows.values()][0].expires_at = new Date(Date.now() - 1000).toISOString();
    await create(post({ scores: ["1"], password: "abcd" }));
    expect(fs.rows.size).toBe(1);
  });
});

describe("papéis e permissões", () => {
  it("só o agilista altera backlog/configurações", async () => {
    expect((await A({ type: "addItem", title: "x" })).status).toBe(403);
    expect((await A({ type: "addItem", title: "x" }, fac)).status).toBe(200);
  });
  it("participante não consegue votar sem entrar nem com valor inválido", async () => {
    await A({ type: "addItem", title: "T" }, fac);
    const v = await V(fac);
    await A({ type: "startVote", itemId: v.items[0].id }, fac);
    expect((await A({ type: "vote", value: "1" })).status).toBe(403);
    const ana = await claim("Ana");
    expect((await A({ type: "vote", value: "99" }, ana)).status).toBe(400);
  });
  it("nome já usado não pode ser reivindicado por outro", async () => {
    await claim("Ana");
    const v = await V(fac);
    const ana = v.participants.find((p: any) => p.name === "Ana");
    expect(ana.claimed).toBe(true);
    expect((await A({ type: "claim", participantId: ana.id })).status).toBe(409);
  });
});

describe("backlog", () => {
  it("adiciona, edita, reordena e remove itens", async () => {
    await A({ type: "addItem", key: "K-1", title: "Um", description: "d1" }, fac);
    await A({ type: "addItem", title: "Dois" }, fac);
    let v = await V(fac);
    expect(v.items.map((i: any) => i.title)).toEqual(["Um", "Dois"]);
    await A({ type: "moveItem", id: v.items[1].id, dir: "up" }, fac);
    await A({ type: "updateItem", id: v.items[0].id, title: "Um!", description: "novo" }, fac);
    v = await V(fac);
    expect(v.items.map((i: any) => i.title)).toEqual(["Dois", "Um!"]);
    await A({ type: "removeItem", id: v.items[0].id }, fac);
    expect((await V(fac)).items).toHaveLength(1);
  });
  it("rejeita item sem título", async () => {
    expect((await A({ type: "addItem", title: "  " }, fac)).status).toBe(400);
  });
  it("importa JSON do Jira (objeto e string) e rejeita inválido", async () => {
    const json = { issues: [{ key: "J-1", fields: { summary: "Do Jira", description: "desc" } }] };
    const r = await A({ type: "importJira", json }, fac);
    expect(r.imported).toBe(1);
    expect((await A({ type: "importJira", json: JSON.stringify(json) }, fac)).imported).toBe(1);
    expect((await A({ type: "importJira", json: "{ruim" }, fac)).status).toBe(400);
    expect((await A({ type: "importJira", json: { issues: [] } }, fac)).status).toBe(400);
    expect((await V(fac)).items[0]).toMatchObject({ key: "J-1", title: "Do Jira", description: "desc" });
  });
  it("define pontuações e participantes", async () => {
    await A({ type: "setScores", scores: ["PP", "P", "M"] }, fac);
    await A({ type: "addParticipant", name: "Dani" }, fac);
    const v = await V(fac);
    expect(v.scores).toEqual(["PP", "P", "M"]);
    expect(v.participants.map((p: any) => p.name)).toContain("Dani");
    expect((await A({ type: "setScores", scores: [] }, fac)).status).toBe(400);
  });
});

describe("votação", () => {
  async function setup(anonymous: boolean) {
    await A({ type: "addItem", title: "Item" }, fac);
    const itemId = (await V(fac)).items[0].id;
    await A({ type: "startVote", itemId, anonymous }, fac);
    return { itemId, ana: await claim("Ana"), bia: await claim("Bia"), caio: await claim("Caio") };
  }

  it("não inicia votação sem participantes", async () => {
    await A({ type: "addItem", title: "I" }, fac);
    const v = await V(fac);
    for (const p of v.participants) await A({ type: "removeParticipant", id: p.id }, fac);
    expect((await A({ type: "startVote", itemId: v.items[0].id }, fac)).status).toBe(400);
  });

  it("contagem de preenchidos e item destacado em votação", async () => {
    const { itemId, ana, bia } = await setup(false);
    await A({ type: "vote", value: "3" }, ana);
    await A({ type: "vote", value: "5" }, bia);
    const v = await V(fac);
    expect(v.round).toMatchObject({ itemId, votedCount: 2, total: 3, anonymous: false });
    expect(v.items[0].status).toBe("voting");
  });

  it("não anônima: agilista vê quem votou; participante não vê votos de outros", async () => {
    const { ana, bia } = await setup(false);
    await A({ type: "vote", value: "3" }, ana);
    const f = await V(fac);
    expect(f.participants.find((p: any) => p.name === "Ana").voted).toBe(true);
    expect(f.participants.find((p: any) => p.name === "Bia").voted).toBe(false);
    const asBia = await V({ "x-participant-token": bia["x-participant-token"] });
    expect(JSON.stringify(asBia)).not.toContain('"voted":true');
    expect(asBia.round.myVote).toBeUndefined();
  });

  it("anônima: ninguém vê quem votou, só a contagem", async () => {
    const { ana } = await setup(true);
    await A({ type: "vote", value: "3" }, ana);
    const f = await V(fac);
    expect(f.participants.every((p: any) => p.voted === undefined)).toBe(true);
    expect(f.round.votedCount).toBe(1);
  });

  it("permite alterar o voto até encerrar", async () => {
    const { ana } = await setup(false);
    await A({ type: "vote", value: "3" }, ana);
    await A({ type: "vote", value: "5" }, ana);
    const v = await V({ "x-participant-token": ana["x-participant-token"] });
    expect(v.round.myVote).toBe("5");
    expect(v.round.votedCount).toBe(1);
  });

  it("votos simultâneos não se perdem", async () => {
    const { ana, bia, caio } = await setup(false);
    await Promise.all([A({ type: "vote", value: "1" }, ana), A({ type: "vote", value: "2" }, bia), A({ type: "vote", value: "3" }, caio)]);
    expect((await V(fac)).round.votedCount).toBe(3);
  });

  it("encerrar: agilista vê individuais, média e mediana; nomes ocultos se anônima", async () => {
    const { ana, bia, caio } = await setup(false);
    await A({ type: "vote", value: "2" }, ana);
    await A({ type: "vote", value: "3" }, bia);
    await A({ type: "vote", value: "?" }, caio);
    await A({ type: "closeVote" }, fac);
    const v = await V(fac);
    expect(v.round).toBeNull();
    const it = v.items[0];
    expect(it.status).toBe("done");
    expect(it.result).toMatchObject({ average: 2.5, median: 2.5 });
    expect(it.result.votes).toEqual(
      expect.arrayContaining([{ name: "Ana", value: "2" }, { name: "Bia", value: "3" }, { name: "Caio", value: "?" }]),
    );
  });

  it("anônima encerrada: agilista vê valores sem nomes", async () => {
    const { ana, bia } = await setup(true);
    await A({ type: "vote", value: "2" }, ana);
    await A({ type: "vote", value: "5" }, bia);
    await A({ type: "closeVote" }, fac);
    const r = (await V(fac)).items[0].result;
    expect(r.votes.every((x: any) => x.name === undefined)).toBe(true);
    expect(r.votes.map((x: any) => x.value).sort()).toEqual(["2", "5"]);
  });

  it("encerrada: participante vê só o seu voto, média e mediana", async () => {
    const { ana, bia } = await setup(false);
    await A({ type: "vote", value: "2" }, ana);
    await A({ type: "vote", value: "8".replace("8", "5") }, bia);
    await A({ type: "closeVote" }, fac);
    const v = await V({ "x-participant-token": ana["x-participant-token"] });
    const r = v.items[0].result;
    expect(r).toMatchObject({ myVote: "2", average: 3.5, median: 3.5, votes: [] });
    expect(JSON.stringify(v.items)).not.toContain("Bia");
    expect(JSON.stringify(v.items)).not.toContain('"5"');
  });

  it("encerrar sem votação aberta falha; votar após encerrar falha", async () => {
    const { ana } = await setup(false);
    await A({ type: "closeVote" }, fac);
    expect((await A({ type: "closeVote" }, fac)).status).toBe(400);
    expect((await A({ type: "vote", value: "1" }, ana)).status).toBe(400);
  });

  it("cancelar volta o item para pendente; revotar zera o resultado", async () => {
    const { itemId, ana } = await setup(false);
    await A({ type: "cancelVote" }, fac);
    expect((await V(fac)).items[0].status).toBe("pending");
    await A({ type: "startVote", itemId }, fac);
    await A({ type: "vote", value: "1" }, ana);
    await A({ type: "closeVote" }, fac);
    await A({ type: "setEstimate", id: itemId, value: "1" }, fac);
    expect((await V(fac)).items[0].estimate).toBe("1");
    await A({ type: "startVote", itemId }, fac);
    const v = await V(fac);
    expect(v.items[0].status).toBe("voting");
    expect(v.items[0]).not.toHaveProperty("estimate");
    expect(v.items[0]).not.toHaveProperty("result");
    expect(v.round.votedCount).toBe(0);
  });

  it("iniciar outra votação devolve a anterior para pendente", async () => {
    await A({ type: "addItem", title: "A" }, fac);
    await A({ type: "addItem", title: "B" }, fac);
    const [a, b] = (await V(fac)).items;
    await A({ type: "startVote", itemId: a.id }, fac);
    await A({ type: "startVote", itemId: b.id }, fac);
    const v = await V(fac);
    expect(v.items.map((i: any) => i.status)).toEqual(["pending", "voting"]);
  });
});

describe("parent do card", () => {
  it("informa e atualiza o parent (manual e via Jira)", async () => {
    await A({ type: "addItem", title: "Filho", parentKey: "E-1", parentTitle: "Épico" }, fac);
    await A({ type: "importJira", json: { issues: [{ key: "J-2", fields: { summary: "S", parent: { key: "E-2", fields: { summary: "Outro" } } } }] } }, fac);
    let v = await V(fac);
    expect(v.items[0].parent).toEqual({ key: "E-1", title: "Épico" });
    expect(v.items[1].parent).toEqual({ key: "E-2", title: "Outro" });
    await A({ type: "updateItem", id: v.items[0].id, parentKey: "", parentTitle: "" }, fac);
    v = await V(fac);
    expect(v.items[0]).not.toHaveProperty("parent");
  });
  it("sem parent informado o campo não aparece", async () => {
    await A({ type: "addItem", title: "Solto" }, fac);
    expect((await V(fac)).items[0]).not.toHaveProperty("parent");
  });
});

describe("agilista também vota", () => {
  it("entra na contagem, vota, e participantes não veem o voto dele", async () => {
    await A({ type: "addItem", title: "I" }, fac);
    const itemId = (await V(fac)).items[0].id;
    expect((await V(fac)).me).toBeUndefined();
    await A({ type: "setFacilitatorVotes", enabled: true, name: "Chefe" }, fac);
    let v = await V(fac);
    expect(v.me).toBeDefined();
    expect(v.participants.find((p: any) => p.id === v.me).name).toBe("Chefe");
    await A({ type: "startVote", itemId, anonymous: false }, fac);
    const ana = await claim("Ana");
    await A({ type: "vote", value: "5" }, fac);
    await A({ type: "vote", value: "3" }, ana);
    v = await V(fac);
    expect(v.round).toMatchObject({ votedCount: 2, total: 4, myVote: "5" });
    await A({ type: "closeVote" }, fac);
    const r = (await V(fac)).items[0].result;
    expect(r).toMatchObject({ average: 4, median: 4, myVote: "5" });
    expect(r.votes).toEqual(expect.arrayContaining([{ name: "Chefe", value: "5" }]));
  });
  it("o nome do agilista não pode ser assumido por convidado; desligar remove o voto", async () => {
    await A({ type: "setFacilitatorVotes", enabled: true }, fac);
    const v = await V(fac);
    expect((await A({ type: "claim", participantId: v.me })).status).toBe(409);
    await A({ type: "addItem", title: "I" }, fac);
    await A({ type: "startVote", itemId: (await V(fac)).items[0].id }, fac);
    await A({ type: "vote", value: "1" }, fac);
    await A({ type: "setFacilitatorVotes", enabled: false }, fac);
    const after = await V(fac);
    expect(after.me).toBeUndefined();
    expect(after.round.votedCount).toBe(0);
    expect(after.participants).toHaveLength(3);
  });
  it("sem opt-in o agilista não consegue votar", async () => {
    await A({ type: "addItem", title: "I" }, fac);
    await A({ type: "startVote", itemId: (await V(fac)).items[0].id }, fac);
    expect((await A({ type: "vote", value: "1" }, fac)).status).toBe(403);
  });
});

describe("exportação", () => {
  const exportUrl = (qs: string, headers: Record<string, string> = fac) =>
    import("@/app/api/sessions/[id]/export/route").then(({ GET }) =>
      GET(new Request(`http://x/?${qs}`, { headers }), ctx(id)),
    );

  async function seed() {
    await A({ type: "addItem", key: "K-1", title: "Com, vírgula", description: 'Diz "oi"\nlinha 2', parentKey: "E-1", parentTitle: "Épico" }, fac);
    await A({ type: "addItem", title: "Sem chave" }, fac);
    const [a] = (await V(fac)).items;
    await A({ type: "startVote", itemId: a.id, anonymous: false }, fac);
    const ana = await claim("Ana");
    const bia = await claim("Bia");
    await A({ type: "vote", value: "2" }, ana);
    await A({ type: "vote", value: "5" }, bia);
    await A({ type: "closeVote" }, fac);
    await A({ type: "setEstimate", id: a.id, value: "3" }, fac);
  }

  it("só o agilista exporta; exige senha/cookie", async () => {
    expect((await exportUrl("mode=summary", {})).status).toBe(403);
    fc.jar.clear();
    expect((await exportUrl("mode=summary")).status).toBe(401);
  });
  it("resumida CSV: chave e point (cai para o título quando não há chave)", async () => {
    await seed();
    const r = await exportUrl("mode=summary&format=csv");
    expect(r.headers.get("content-disposition")).toContain(".csv");
    const lines = (await r.text()).replace("﻿", "").split("\r\n");
    expect(lines).toEqual(["key,point", "K-1,3", "Sem chave,"]);
  });
  it("resumida JSON", async () => {
    await seed();
    expect(await (await exportUrl("mode=summary&format=json")).json()).toEqual([
      { key: "K-1", point: "3" },
      { key: "Sem chave", point: "" },
    ]);
  });
  it("completa JSON: todas as infos do card, votos, média e mediana", async () => {
    await seed();
    const j = await (await exportUrl("mode=full&format=json")).json();
    expect(j[0]).toMatchObject({
      key: "K-1", title: "Com, vírgula", description: 'Diz "oi"\nlinha 2',
      parent_key: "E-1", parent_title: "Épico", status: "done", estimate: "3", average: 3.5, median: 3.5, anonymous: false,
    });
    expect(j[0].votes).toEqual(expect.arrayContaining([{ participant: "Ana", value: "2" }, { participant: "Bia", value: "5" }]));
    expect(j[1]).toMatchObject({ status: "pending", votes: [] });
  });
  it("completa CSV escapa vírgulas, aspas e quebras de linha", async () => {
    await seed();
    const csv = await (await exportUrl("mode=full&format=csv")).text();
    expect(csv).toContain('"Com, vírgula"');
    expect(csv).toContain('"Diz ""oi""\nlinha 2"');
    expect(csv).toContain("Ana=2; Bia=5");
  });
  it("votação anônima não vaza nomes na exportação", async () => {
    await A({ type: "addItem", key: "K-9", title: "Anon" }, fac);
    await A({ type: "startVote", itemId: (await V(fac)).items[0].id, anonymous: true }, fac);
    await A({ type: "vote", value: "2" }, await claim("Ana"));
    await A({ type: "closeVote" }, fac);
    const csv = await (await exportUrl("mode=full&format=csv")).text();
    expect(csv).not.toContain("Ana");
    const j = await (await exportUrl("mode=full&format=json")).json();
    expect(j[0].votes).toEqual([{ participant: null, value: "2" }]);
  });
});

describe("tipo do card", () => {
  it("define o tipo ao criar/editar e na exportação completa", async () => {
    await A({ type: "addItem", title: "Bug feio", type_: "Bug" }, fac);
    let v = await V(fac);
    expect(v.items[0].type).toBe("Bug");
    await A({ type: "updateItem", id: v.items[0].id, type_: "Story" }, fac);
    expect((await V(fac)).items[0].type).toBe("Story");
    const { GET } = await import("@/app/api/sessions/[id]/export/route");
    const j = await (await GET(new Request("http://x/?mode=full&format=json", { headers: fac }), ctx(id))).json();
    expect(j[0].type).toBe("Story");
  });
});

describe("planejamento da sprint", () => {
  const items3 = async () => {
    for (const t of ["A", "B", "C"]) await A({ type: "addItem", title: t }, fac);
    return (await V(fac)).items;
  };
  it("não está pronto até todos votarem ou o agilista concluir", async () => {
    const [a] = await items3();
    expect((await V(fac)).plan).toMatchObject({ ready: false, concluded: false, capacity: null, selected: [] });
    await A({ type: "concludeVoting", value: true }, fac);
    expect((await V(fac)).plan).toMatchObject({ ready: true, concluded: true });
    await A({ type: "concludeVoting", value: false }, fac);
    expect((await V(fac)).plan.ready).toBe(false);
    for (const i of (await V(fac)).items) {
      await A({ type: "startVote", itemId: i.id }, fac);
      await A({ type: "vote", value: "1" }, await claim("Ana").catch(() => ({}) as any)).catch(() => {});
      await A({ type: "closeVote" }, fac);
    }
    expect((await V(fac)).plan.ready).toBe(true);
    expect(a).toBeDefined();
  });
  it("não conclui com votação aberta", async () => {
    const [a] = await items3();
    await A({ type: "startVote", itemId: a.id }, fac);
    expect((await A({ type: "concludeVoting", value: true }, fac)).status).toBe(400);
  });
  it("agilista define limite e seleção; participante vê mas não altera", async () => {
    const [a, b] = await items3();
    expect((await A({ type: "setPlan", capacity: 20, selected: [a.id] }, fac)).status).toBe(200);
    const ana = await claim("Ana");
    const v = await V({ "x-participant-token": ana["x-participant-token"] });
    expect(v.plan).toMatchObject({ capacity: 20, selected: [a.id] });
    expect((await A({ type: "setPlan", selected: [b.id] }, ana)).status).toBe(403);
    expect((await A({ type: "concludeVoting", value: true }, ana)).status).toBe(403);
  });
  it("valida limite e ignora ids inexistentes; remover item limpa da seleção", async () => {
    const [a, b] = await items3();
    expect((await A({ type: "setPlan", capacity: -1 }, fac)).status).toBe(400);
    expect((await A({ type: "setPlan", capacity: "abc" }, fac)).status).toBe(400);
    await A({ type: "setPlan", selected: [a.id, b.id, "fantasma"] }, fac);
    await A({ type: "removeItem", id: b.id }, fac);
    expect((await V(fac)).plan.selected).toEqual([a.id]);
    await A({ type: "setPlan", capacity: null }, fac);
    expect((await V(fac)).plan.capacity).toBeNull();
  });
  it("exportação completa marca in_sprint", async () => {
    const [a] = await items3();
    await A({ type: "setPlan", selected: [a.id] }, fac);
    const { GET } = await import("@/app/api/sessions/[id]/export/route");
    const j = await (await GET(new Request("http://x/?mode=full&format=json", { headers: fac }), ctx(id))).json();
    expect(j.map((x: any) => x.in_sprint)).toEqual(["sim", "não", "não"]);
  });
});
