import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "crypto";
import type { Participant, Session } from "@/lib/types";
import { closeRound, getSession, mutate, toView } from "@/lib/store";
import { hasAccess } from "@/lib/auth";
import { parseJira, newId } from "@/lib/jira";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = Record<string, any>;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const existing = await getSession(id);
  if (!existing) return NextResponse.json({ error: "Sessão não encontrada ou expirada" }, { status: 404 });
  if (!(await hasAccess(existing))) return NextResponse.json({ error: "locked" }, { status: 401 });

  const b: Body = await req.json();
  const facToken = req.headers.get("x-facilitator-token");
  const partToken = req.headers.get("x-participant-token");
  let extra: Body = {};

  try {
    const out = await mutate(id, (s) => {
      const isFac = !!facToken && facToken === s.facilitatorToken;
      const me =
        (partToken ? s.participants.find((p) => p.token === partToken) : undefined) ??
        (isFac ? s.participants.find((p) => p.id === s.facilitatorPid) : undefined);
      extra = {};
      apply(s, b, isFac, me, partToken, (e) => (extra = e));
    });
    if (!out) return NextResponse.json({ error: "Sessão não encontrada ou expirada" }, { status: 404 });
    return NextResponse.json({ view: toView(out.session, facToken, partToken), ...extra });
  } catch (e) {
    if (e instanceof Fail) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

function parentOf(b: Body): { parent?: { key?: string; title?: string } } {
  const key = String(b.parentKey ?? "").trim();
  const title = String(b.parentTitle ?? "").trim();
  return key || title ? { parent: { ...(key ? { key } : {}), ...(title ? { title } : {}) } } : {};
}

class Fail extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function apply(
  s: Session,
  b: Body,
  isFac: boolean,
  me: Participant | undefined,
  partToken: string | null,
  setExtra: (e: Body) => void,
) {
  const fail: (m: string, status?: number) => never = (m, status = 400) => {
    throw new Fail(m, status);
  };
  let extra: Body = {};
  switch (b.type) {
    // ---------- participant ----------
    case "claim": {
      const p = s.participants.find((x) => x.id === b.participantId);
      if (!p) fail("Participante inválido");
      if (p.token && p.token !== partToken) fail("Este nome já está em uso", 409);
      p.token = p.token ?? randomBytes(16).toString("hex");
      extra = { participantToken: p.token };
      break;
    }
    case "vote": {
      if (!me) fail("Entre como participante primeiro", 403);
      if (!s.round) fail("Não há votação aberta");
      if (!s.scores.includes(b.value)) fail("Valor inválido");
      s.round.votes[me.id] = b.value;
      break;
    }

    // ---------- facilitator ----------
    default: {
      if (!isFac) fail("Apenas o agilista pode fazer isso", 403);
      switch (b.type) {
        case "setScores": {
          const sc = [...new Set((b.scores as string[]).map((x) => String(x).trim()).filter(Boolean))];
          if (!sc.length) fail("Defina ao menos uma pontuação");
          s.scores = sc;
          break;
        }
        case "setName":
          s.name = String(b.name).trim() || s.name;
          break;
        case "setFacilitatorVotes": {
          const current = s.participants.find((p) => p.id === s.facilitatorPid);
          if (b.enabled) {
            const name = String(b.name ?? "").trim() || "Agilista";
            if (current) current.name = name;
            else {
              const pid = randomUUID();
              // token aleatório e nunca enviado: impede que um convidado "assuma" este nome
              s.participants.push({ id: pid, name, token: randomBytes(16).toString("hex") });
              s.facilitatorPid = pid;
            }
          } else if (current) {
            s.participants = s.participants.filter((p) => p.id !== current.id);
            if (s.round) delete s.round.votes[current.id];
            s.facilitatorPid = undefined;
          }
          break;
        }
        case "addParticipant": {
          const name = String(b.name ?? "").trim();
          if (name) s.participants.push({ id: randomUUID(), name });
          break;
        }
        case "removeParticipant":
          s.participants = s.participants.filter((p) => p.id !== b.id);
          if (s.facilitatorPid === b.id) s.facilitatorPid = undefined;
          if (s.round) delete s.round.votes[b.id];
          break;
        case "releaseParticipant": {
          const p = s.participants.find((x) => x.id === b.id);
          if (p) delete p.token;
          break;
        }
        case "addItem": {
          const title = String(b.title ?? "").trim();
          if (!title) fail("Informe o título");
          s.items.push({
            id: newId(),
            key: String(b.key ?? "").trim() || undefined,
            title,
            description: String(b.description ?? "").trim(),
            ...parentOf(b),
            ...(String(b.type_ ?? "").trim() ? { type: String(b.type_).trim() } : {}),
            status: "pending",
          });
          break;
        }
        case "importJira": {
          let parsed;
          try {
            parsed = parseJira(typeof b.json === "string" ? JSON.parse(b.json) : b.json);
          } catch {
            fail("JSON inválido");
          }
          if (!parsed.length) fail("Nenhuma issue encontrada no JSON");
          parsed.forEach((i) => s.items.push({ ...i, id: newId(), status: "pending" }));
          extra = { imported: parsed.length };
          break;
        }
        case "updateItem": {
          const it = s.items.find((i) => i.id === b.id);
          if (!it) fail("Item não encontrado");
          if (typeof b.title === "string" && b.title.trim()) it.title = b.title.trim();
          if (typeof b.description === "string") it.description = b.description;
          if (typeof b.key === "string") it.key = b.key.trim() || undefined;
          if (typeof b.type_ === "string") it.type = b.type_.trim() || undefined;
          if ("parentKey" in b || "parentTitle" in b) it.parent = parentOf(b).parent;
          break;
        }
        case "removeItem":
          if (s.round?.itemId === b.id) s.round = null;
          s.items = s.items.filter((i) => i.id !== b.id);
          break;
        case "moveItem": {
          const i = s.items.findIndex((x) => x.id === b.id);
          const j = i + (b.dir === "up" ? -1 : 1);
          if (i >= 0 && j >= 0 && j < s.items.length) [s.items[i], s.items[j]] = [s.items[j], s.items[i]];
          break;
        }
        case "startVote": {
          const it = s.items.find((i) => i.id === b.itemId);
          if (!it) fail("Item não encontrado");
          if (!s.participants.length) fail("Adicione participantes antes de votar");
          if (s.round) {
            const prev = s.items.find((i) => i.id === s.round!.itemId);
            if (prev) prev.status = "pending";
          }
          it.status = "voting";
          it.result = undefined;
          it.estimate = undefined;
          s.round = { itemId: it.id, anonymous: !!b.anonymous, votes: {} };
          break;
        }
        case "closeVote":
          if (!s.round) fail("Não há votação aberta");
          closeRound(s);
          break;
        case "cancelVote": {
          if (s.round) {
            const it = s.items.find((i) => i.id === s.round!.itemId);
            if (it) it.status = "pending";
            s.round = null;
          }
          break;
        }
        case "setPlan": {
          const plan = (s.plan ??= { capacity: null, selected: [], concluded: false });
          if ("capacity" in b) {
            const c = b.capacity === null || b.capacity === "" ? null : Number(b.capacity);
            if (c !== null && (!Number.isFinite(c) || c < 0)) fail("Limite de pontos inválido");
            plan.capacity = c;
          }
          if (Array.isArray(b.selected)) {
            const ids = new Set(s.items.map((i) => i.id));
            plan.selected = [...new Set((b.selected as string[]).filter((x) => ids.has(x)))];
          }
          break;
        }
        case "concludeVoting": {
          const plan = (s.plan ??= { capacity: null, selected: [], concluded: false });
          if (b.value && s.round) fail("Encerre a votação aberta antes de concluir");
          plan.concluded = !!b.value;
          break;
        }
        case "setEstimate": {
          const it = s.items.find((i) => i.id === b.id);
          if (!it) fail("Item não encontrado");
          it.estimate = b.value ? String(b.value) : undefined;
          break;
        }
        default:
          fail("Ação desconhecida");
      }
    }
  }

  setExtra(extra);
}
