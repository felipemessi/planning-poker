import { randomBytes, randomUUID } from "crypto";
import type { Session, View, ViewItem } from "./types";
import { stats } from "./stats";
import { supabase } from "./supabase";

const TTL_DAYS = 30;

export class Conflict extends Error {}

async function load(id: string): Promise<{ session: Session; version: number } | null> {
  const { data, error } = await supabase()
    .from("sessions")
    .select("data, version, expires_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  if (new Date(data.expires_at).getTime() < Date.now()) {
    await supabase().from("sessions").delete().eq("id", id); // expirou: apaga
    return null;
  }
  return { session: data.data as Session, version: data.version };
}

export async function getSession(id: string) {
  return (await load(id))?.session ?? null;
}

export async function createSession(
  name: string,
  scores: string[],
  participantNames: string[],
  passwordHash: string,
): Promise<Session> {
  const s: Session = {
    id: randomBytes(4).toString("hex"),
    name: name || "Planning Poker",
    facilitatorToken: randomBytes(16).toString("hex"),
    passwordHash,
    scores,
    items: [],
    participants: participantNames.map((n) => ({ id: randomUUID(), name: n })),
    round: null,
  };
  const db = supabase();
  // limpeza oportunista (o pg_cron também faz isso)
  await db.from("sessions").delete().lt("expires_at", new Date().toISOString());
  const { error } = await db.from("sessions").insert({
    id: s.id,
    data: s,
    expires_at: new Date(Date.now() + TTL_DAYS * 86400_000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return s;
}

/**
 * Read-modify-write com controle otimista de versão: se outra requisição gravar
 * ao mesmo tempo, relê e reaplica `fn`. Se `fn` lançar, nada é gravado.
 */
export async function mutate<T>(id: string, fn: (s: Session) => T): Promise<{ session: Session; result: T } | null> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await load(id);
    if (!cur) return null;
    const result = fn(cur.session);
    const { data, error } = await supabase()
      .from("sessions")
      .update({ data: cur.session, version: cur.version + 1 })
      .eq("id", id)
      .eq("version", cur.version)
      .select("id");
    if (error) throw new Error(error.message);
    if (data && data.length) return { session: cur.session, result };
  }
  throw new Conflict("Muitas atualizações simultâneas, tente novamente");
}

export function toView(s: Session, facToken?: string | null, partToken?: string | null): View {
  const isFac = !!facToken && facToken === s.facilitatorToken;
  const meP = !isFac && partToken ? s.participants.find((p) => p.token === partToken) : undefined;
  const role = isFac ? "facilitator" : meP ? "participant" : "guest";
  // quem vota nesta requisição: participante logado, ou o agilista se ele optou por votar
  const voter = isFac ? s.participants.find((p) => p.id === s.facilitatorPid) : meP;
  const r = s.round;

  const items: ViewItem[] = s.items.map(({ result, ...it }) => {
    if (!result) return it;
    const names = new Map(s.participants.map((p) => [p.id, p.name]));
    let votes: { name?: string; value: string }[] = [];
    if (isFac) {
      votes = Object.entries(result.votes).map(([pid, value]) => ({
        name: result.anonymous ? undefined : names.get(pid),
        value,
      }));
      if (result.anonymous) votes.sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }));
    }
    return {
      ...it,
      result: {
        anonymous: result.anonymous,
        average: result.average,
        median: result.median,
        votes,
        myVote: voter ? result.votes[voter.id] : undefined,
      },
    };
  });

  return {
    id: s.id,
    name: s.name,
    role,
    me: voter?.id,
    scores: s.scores,
    items,
    participants: s.participants.map((p) => ({
      id: p.id,
      name: p.name,
      claimed: !!p.token,
      // who has voted is only shown to the facilitator on non-anonymous rounds
      voted: isFac && r && !r.anonymous ? p.id in r.votes : undefined,
    })),
    plan: {
      capacity: s.plan?.capacity ?? null,
      selected: (s.plan?.selected ?? []).filter((id) => s.items.some((i) => i.id === id)),
      concluded: !!s.plan?.concluded,
      // pronta quando todos os itens foram votados ou o agilista concluiu
      ready: !!s.plan?.concluded || (s.items.length > 0 && s.items.every((i) => i.status === "done")),
    },
    round: r && {
      itemId: r.itemId,
      anonymous: r.anonymous,
      votedCount: Object.keys(r.votes).length,
      total: s.participants.length,
      myVote: voter ? r.votes[voter.id] : undefined,
    },
  };
}

export function closeRound(s: Session) {
  const r = s.round;
  if (!r) return;
  const item = s.items.find((i) => i.id === r.itemId);
  if (item) {
    item.status = "done";
    item.result = { votes: r.votes, anonymous: r.anonymous, ...stats(Object.values(r.votes)), closedAt: Date.now() };
  }
  s.round = null;
}
