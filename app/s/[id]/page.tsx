"use client";
import { useParams } from "next/navigation";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useSession, type Api } from "@/lib/useSession";
import { Backlog } from "@/components/Backlog";
import type { View, ViewItem } from "@/lib/types";

export default function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { view, api, notFound, locked, refresh } = useSession(id);

  if (notFound) return <div className="wrap"><h1>Sessão não encontrada ou expirada</h1><a href="/">Criar nova sessão</a></div>;
  if (locked) return <Unlock id={id} onDone={refresh} />;
  if (!view) return <div className="wrap muted">Carregando…</div>;

  return (
    <div className="wrap">
      <Header view={view} />
      {view.role !== "guest" && <PlanBar view={view} api={api} id={id} />}
      {view.role === "facilitator" && <Facilitator view={view} api={api} />}
      {view.role === "participant" && <Participant view={view} api={api} />}
      {view.role === "guest" && <Join view={view} api={api} />}
    </div>
  );
}

function PlanBar({ view, api, id }: { view: View; api: Api; id: string }) {
  const fac = view.role === "facilitator";
  const { ready, concluded } = view.plan;
  if (!ready && !(fac && view.items.length > 0 && !view.round)) return null;
  return (
    <div className="card row between" style={{ background: "color-mix(in srgb,var(--ok) 12%,var(--card))" }}>
      <span>
        {ready
          ? concluded ? "Votações concluídas pelo agilista." : "Todos os itens foram votados."
          : "Quer encerrar as votações e montar a sprint?"}
      </span>
      <span className="row">
        {ready && <Link href={`/s/${id}/plan`}><button className="pri">📋 Planejar sprint</button></Link>}
        {fac && !concluded && !view.round && (
          <button onClick={() => api({ type: "concludeVoting", value: true })}>Concluir votações</button>
        )}
        {fac && concluded && <button className="sm" onClick={() => api({ type: "concludeVoting", value: false })}>Reabrir votações</button>}
      </span>
    </div>
  );
}

function Unlock({ id, onDone }: { id: string; onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  async function submit() {
    const res = await fetch(`/api/sessions/${id}/auth`, { method: "POST", body: JSON.stringify({ password: pw }) });
    if (res.ok) onDone();
    else setErr((await res.json()).error ?? "Erro");
  }
  return (
    <div className="wrap" style={{ maxWidth: 420 }}>
      <h1>🔒 Planning Poker</h1>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Informe a senha da sessão</h2>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()} />
        {err && <div className="err">{err}</div>}
        <button className="pri" style={{ marginTop: 10 }} onClick={submit} disabled={!pw}>Entrar</button>
      </div>
    </div>
  );
}

function Header({ view }: { view: View }) {
  const [copied, setCopied] = useState(false);
  const label = { facilitator: "Agilista", participant: "Participante", guest: "Visitante" }[view.role];
  return (
    <div className="row between" style={{ marginBottom: 16 }}>
      <div>
        <h1>🃏 {view.name}</h1>
        <span className="badge">{label}{view.me ? ` · ${view.participants.find((p) => p.id === view.me)?.name}` : ""}</span>
      </div>
      {view.role === "facilitator" && (
        <button
          onClick={() => {
            navigator.clipboard.writeText(location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Link copiado ✓" : "Copiar link para o time"}
        </button>
      )}
    </div>
  );
}

/* ---------------- Guest ---------------- */
function Join({ view, api }: { view: View; api: Api }) {
  const [err, setErr] = useState("");
  return (
    <div className="card" style={{ maxWidth: 480 }}>
      <h2>Quem é você?</h2>
      <p className="muted">Escolha seu nome na lista de participantes.</p>
      {view.participants.length === 0 && <p className="muted">O agilista ainda não adicionou participantes.</p>}
      <div className="row">
        {view.participants.map((p) => (
          <button
            key={p.id}
            disabled={p.claimed}
            onClick={async () => {
              const r = await api({ type: "claim", participantId: p.id });
              if (!r.ok) setErr(r.error ?? "");
            }}
          >
            {p.name} {p.claimed && "(em uso)"}
          </button>
        ))}
      </div>
      {err && <div className="err">{err}</div>}
      <p className="muted" style={{ marginTop: 14 }}>
        É o agilista? Abra este link no mesmo navegador em que criou a sessão.
      </p>
    </div>
  );
}

/* ---------------- Shared pieces ---------------- */
function Consolidated({ item, view }: { item: ViewItem; view: View }) {
  const r = item.result;
  if (!r) return null;
  return (
    <div className="stats">
      {view.role === "participant" && (
        <div className="stat"><b>{r.myVote ?? "–"}</b><span>Seu voto</span></div>
      )}
      <div className="stat"><b>{r.average ?? "–"}</b><span>Média</span></div>
      <div className="stat"><b>{r.median ?? "–"}</b><span>Mediana</span></div>
      {item.estimate && <div className="stat"><b>{item.estimate}</b><span>Estimativa final</span></div>}
    </div>
  );
}

function Desc({ text, defaultOpen }: { text: string; defaultOpen?: boolean }) {
  const long = text.length > 240 || text.split("\n").length > 4;
  const [open, setOpen] = useState(defaultOpen || !long);
  return (
    <>
      <p className={`desc ${open ? "" : "clamp"}`}>{text}</p>
      {long && (
        <button className="sm link" onClick={() => setOpen(!open)}>
          {open ? "▲ Recolher descrição" : "▼ Mostrar descrição completa"}
        </button>
      )}
    </>
  );
}

function Parent({ parent }: { parent?: ViewItem["parent"] }) {
  if (!parent) return null;
  return (
    <div className="muted" style={{ marginTop: 2 }}>
      ↑ Pai: {parent.key && <b>{parent.key}</b>} {parent.title}
    </div>
  );
}

function ItemHead({ item }: { item: ViewItem }) {
  const label = { pending: "Pendente", voting: "Votando", done: "Concluído" }[item.status];
  return (
    <div className="row between">
      <div className="row">
        <span className={`badge ${item.status}`}>{label}</span>
        {item.key && <b>{item.key}</b>}
        {item.type && <span className="badge">{item.type}</span>}
        <h3>{item.title}</h3>
      </div>
      <Parent parent={item.parent} />
    </div>
  );
}

/* ---------------- Cartas de votação (participante e agilista-votante) ---------------- */
function VoteCards({ view, api, round }: { view: View; api: Api; round: NonNullable<View["round"]> }) {
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => setSel(null), [round.itemId]);
  return (
    <>
      <div className="cards">
        {view.scores.map((s) => (
          <button
            key={s}
            className={`poker ${sel === s ? "sel" : ""} ${round.myVote === s ? "mine" : ""}`}
            onClick={() => setSel(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="row">
        <button
          className="pri"
          disabled={!sel || sel === round.myVote}
          onClick={async () => {
            const r = await api({ type: "vote", value: sel });
            setErr(r.ok ? "" : r.error ?? "");
          }}
        >
          {round.myVote ? "Alterar voto" : "Confirmar voto"}{sel ? ` (${sel})` : ""}
        </button>
        {round.myVote && <span className="muted">✓ Voto registrado: <b>{round.myVote}</b> — você pode alterar até o encerramento.</span>}
      </div>
      {err && <div className="err">{err}</div>}
      <p className="muted">{round.votedCount} de {round.total} já votaram.</p>
    </>
  );
}

/* ---------------- Participant ---------------- */
function Participant({ view, api }: { view: View; api: Api }) {
  const round = view.round;
  const current = round && view.items.find((i) => i.id === round.itemId);

  return (
    <>
      {current && round && (
        <div className="card" style={{ border: "2px solid var(--warn)" }}>
          <span className="badge voting">Votação aberta{round.anonymous ? " · anônima" : ""}</span>
          <h2 style={{ marginTop: 8 }}>{current.key && `${current.key} – `}{current.title}</h2>
          <Parent parent={current.parent} />
          {current.description && <Desc text={current.description} defaultOpen />}
          <VoteCards view={view} api={api} round={round} />
        </div>
      )}
      <h2>Backlog (por prioridade)</h2>
      <Backlog
        items={view.items}
        empty={<p className="muted">Nenhum item ainda.</p>}
        render={(it, n) => (
          <div className={`item ${it.status === "voting" ? "voting" : ""}`}>
            <ItemHead item={it} />
            <span className="muted">#{n + 1}</span>
            {it.description && <Desc text={it.description} />}
            {it.status === "done" && <Consolidated item={it} view={view} />}
          </div>
        )}
      />
    </>
  );
}

/* ---------------- Facilitator ---------------- */
function Facilitator({ view, api }: { view: View; api: Api }) {
  const [anon, setAnon] = useState(false);
  const [err, setErr] = useState("");
  const run = async (b: Record<string, unknown>) => {
    const r = await api(b);
    setErr(r.ok ? "" : r.error ?? "");
    return r;
  };
  const round = view.round;
  const current = round && view.items.find((i) => i.id === round.itemId);

  return (
    <div className="grid">
      <div>
        {err && <div className="err">{err}</div>}
        {current && round && (
          <div className="card" style={{ border: "2px solid var(--warn)" }}>
            <span className="badge voting">Votação aberta{round.anonymous ? " · anônima" : ""}</span>
            <h2 style={{ marginTop: 8 }}>{current.key && `${current.key} – `}{current.title}</h2>
            <Parent parent={current.parent} />
            {current.description && <Desc text={current.description} />}
            {view.me && <VoteCards view={view} api={api} round={round} />}
            <div className="row between" style={{ marginTop: 8 }}>
              <b>{round.votedCount} de {round.total} preencheram</b>
              <div className="row">
                <button onClick={() => run({ type: "cancelVote" })}>Cancelar</button>
                <button className="pri" onClick={() => run({ type: "closeVote" })}>Encerrar votação</button>
              </div>
            </div>
            <div className="progress"><div style={{ width: `${round.total ? (round.votedCount / round.total) * 100 : 0}%` }} /></div>
            {!round.anonymous && (
              <div className="tag">
                {view.participants.map((p) => (
                  <span key={p.id} className="chip">{p.voted ? "✅" : "⏳"} {p.name}</span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="row between">
          <h2>Backlog</h2>
          <label className="row" style={{ margin: 0 }}>
            <input type="checkbox" style={{ width: "auto" }} checked={anon} onChange={(e) => setAnon(e.target.checked)} />
            Próxima votação anônima
          </label>
        </div>
        <Backlog
          items={view.items}
          empty={<p className="muted">Adicione itens manualmente ou importe um JSON do Jira ao lado →</p>}
          render={(it, n, canMove) => <FacItem item={it} n={n} view={view} run={run} anon={anon} canMove={canMove} />}
        />
      </div>

      <div>
        <AddItem run={run} />
        <ImportJira run={run} />
        <Scores view={view} run={run} />
        <People view={view} run={run} />
        <Export />
      </div>
    </div>
  );
}

function FacItem({ item, n, view, run, anon, canMove }: { item: ViewItem; n: number; view: View; run: (b: Record<string, unknown>) => Promise<unknown>; anon: boolean; canMove: boolean }) {
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState(item.title);
  const [d, setD] = useState(item.description);
  const [pk, setPk] = useState(item.parent?.key ?? "");
  const [pt, setPt] = useState(item.parent?.title ?? "");
  const [ty, setTy] = useState(item.type ?? "");
  const r = item.result;
  return (
    <div className={`item ${item.status === "voting" ? "voting" : ""}`}>
      <div className="row between">
        <ItemHead item={item} />
        <div className="row">
          <button className="sm" onClick={() => run({ type: "moveItem", id: item.id, dir: "up" })} disabled={!canMove || n === 0}>↑</button>
          <button className="sm" onClick={() => run({ type: "moveItem", id: item.id, dir: "down" })} disabled={!canMove || n === view.items.length - 1}>↓</button>
          <button className="sm" onClick={() => setEdit(!edit)}>✎</button>
          <button className="sm danger" onClick={() => confirm("Remover item?") && run({ type: "removeItem", id: item.id })}>✕</button>
        </div>
      </div>
      {edit ? (
        <>
          <input value={t} onChange={(e) => setT(e.target.value)} style={{ marginTop: 8 }} />
          <input placeholder="Tipo" value={ty} onChange={(e) => setTy(e.target.value)} style={{ marginTop: 6 }} />
          <div className="row" style={{ marginTop: 6 }}>
            <input style={{ flex: 1 }} placeholder="Pai: chave" value={pk} onChange={(e) => setPk(e.target.value)} />
            <input style={{ flex: 2 }} placeholder="Pai: título" value={pt} onChange={(e) => setPt(e.target.value)} />
          </div>
          <textarea value={d} onChange={(e) => setD(e.target.value)} style={{ marginTop: 6 }} />
          <button className="sm pri" onClick={async () => { await run({ type: "updateItem", id: item.id, title: t, description: d, parentKey: pk, parentTitle: pt }); setEdit(false); }}>Salvar</button>
        </>
      ) : (
        item.description && <Desc text={item.description} />
      )}
      {item.status !== "voting" && (
        <div style={{ marginTop: 8 }}>
          <button className="sm pri" disabled={!!view.round && view.round.itemId !== item.id && false} onClick={() => run({ type: "startVote", itemId: item.id, anonymous: anon })}>
            {item.status === "done" ? "Votar novamente" : "Iniciar votação"}
          </button>
        </div>
      )}
      {r && (
        <>
          <div className="stats">
            <div className="stat"><b>{r.average ?? "–"}</b><span>Média</span></div>
            <div className="stat"><b>{r.median ?? "–"}</b><span>Mediana</span></div>
            <div className="stat"><b>{item.estimate ?? "–"}</b><span>Estimativa final</span></div>
          </div>
          <div className="tag" style={{ marginTop: 8 }}>
            {r.votes.map((v, i) => (
              <span key={i} className="chip">{r.anonymous ? "🕶" : v.name}: <b>{v.value}</b></span>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <span className="muted">Definir estimativa:</span>
            {view.scores.map((s) => (
              <button key={s} className="sm" style={item.estimate === s ? { background: "var(--ok)", color: "#fff" } : {}}
                onClick={() => run({ type: "setEstimate", id: item.id, value: item.estimate === s ? "" : s })}>{s}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type Run = (b: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; data?: any }>;

function AddItem({ run }: { run: Run }) {
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [pk, setPk] = useState("");
  const [pt, setPt] = useState("");
  const [ty, setTy] = useState("");
  return (
    <div className="card">
      <h2>Novo item</h2>
      <input placeholder="Chave (ex.: PROJ-123, opcional)" value={key} onChange={(e) => setKey(e.target.value)} />
      <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} style={{ marginTop: 6 }} />
      <input placeholder="Tipo (Story, Bug… opcional)" value={ty} onChange={(e) => setTy(e.target.value)} style={{ marginTop: 6 }} />
      <div className="row" style={{ marginTop: 6 }}>
        <input style={{ flex: 1 }} placeholder="Pai: chave (opcional)" value={pk} onChange={(e) => setPk(e.target.value)} />
        <input style={{ flex: 2 }} placeholder="Pai: título (opcional)" value={pt} onChange={(e) => setPt(e.target.value)} />
      </div>
      <textarea placeholder="Descrição" value={desc} onChange={(e) => setDesc(e.target.value)} style={{ marginTop: 6 }} />
      <button className="pri" disabled={!title.trim()} style={{ marginTop: 8 }}
        onClick={async () => {
          const r = await run({ type: "addItem", key, title, description: desc, parentKey: pk, parentTitle: pt, type_: ty });
          if (r.ok) { setKey(""); setTitle(""); setDesc(""); setPk(""); setPt(""); setTy(""); }
        }}>Adicionar</button>
    </div>
  );
}

function ImportJira({ run }: { run: Run }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const doImport = async (json: string) => {
    const r = await run({ type: "importJira", json });
    if (r.ok) { setMsg(`${r.data.imported} item(ns) importado(s)`); setText(""); } else setMsg("");
  };
  return (
    <div className="card">
      <h2>Importar do Jira (JSON)</h2>
      <p className="muted">Resultado da busca REST (<code>{"{issues:[…]}"}</code>), uma issue ou lista. Extrai <code>key</code>, <code>summary</code> e <code>description</code>.</p>
      <input type="file" accept=".json,application/json" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (f) doImport(await f.text());
        e.target.value = "";
      }} />
      <textarea placeholder="…ou cole o JSON aqui" value={text} onChange={(e) => setText(e.target.value)} style={{ marginTop: 6 }} />
      <button disabled={!text.trim()} onClick={() => doImport(text)}>Importar</button>
      {msg && <span className="muted" style={{ marginLeft: 8 }}>{msg}</span>}
    </div>
  );
}

function Scores({ view, run }: { view: View; run: Run }) {
  const [v, setV] = useState(view.scores.join(", "));
  return (
    <div className="card">
      <h2>Pontuações</h2>
      <input value={v} onChange={(e) => setV(e.target.value)} />
      <p className="muted">Valores não numéricos (?, ☕) não entram na média/mediana.</p>
      <button onClick={() => run({ type: "setScores", scores: v.split(/[,\n]/) })} disabled={!!view.round}>Salvar</button>
      {view.round && <span className="muted"> (indisponível durante votação)</span>}
    </div>
  );
}

function People({ view, run }: { view: View; run: Run }) {
  const [name, setName] = useState("");
  const [myName, setMyName] = useState("Agilista");
  return (
    <div className="card">
      <h2>Participantes ({view.participants.length})</h2>
      <div className="row" style={{ marginBottom: 8 }}>
        <label className="row" style={{ margin: 0 }}>
          <input type="checkbox" style={{ width: "auto" }} checked={!!view.me}
            onChange={(e) => run({ type: "setFacilitatorVotes", enabled: e.target.checked, name: myName })} />
          Eu também voto
        </label>
        <input style={{ flex: 1, minWidth: 90 }} value={myName} onChange={(e) => setMyName(e.target.value)}
          onBlur={() => view.me && run({ type: "setFacilitatorVotes", enabled: true, name: myName })} placeholder="Seu nome" />
      </div>
      {view.participants.map((p) => (
        <div key={p.id} className="row between" style={{ marginBottom: 4 }}>
          <span>{p.name} <span className="muted">{p.id === view.me ? "· agilista (você)" : p.claimed ? "· conectado" : "· aguardando"}</span></span>
          <span className="row">
            {p.claimed && p.id !== view.me && <button className="sm" title="Liberar o nome para outra pessoa" onClick={() => run({ type: "releaseParticipant", id: p.id })}>liberar</button>}
            <button className="sm danger" onClick={() => run({ type: "removeParticipant", id: p.id })}>✕</button>
          </span>
        </div>
      ))}
      <div className="row" style={{ marginTop: 8 }}>
        <input style={{ flex: 1 }} placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { run({ type: "addParticipant", name }); setName(""); } }} />
        <button onClick={() => { run({ type: "addParticipant", name }); setName(""); }}>+</button>
      </div>
    </div>
  );
}

function Export() {
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const { id } = useParams<{ id: string }>();
  async function download(mode: "full" | "summary", format: "csv" | "json") {
    setBusy(`${mode}-${format}`);
    setErr("");
    try {
      const res = await fetch(`/api/sessions/${id}/export?mode=${mode}&format=${format}`, {
        headers: { "x-facilitator-token": localStorage.getItem(`pp:fac:${id}`) ?? "" },
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const name = /filename="(.+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `export.${format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao exportar");
    }
    setBusy("");
  }
  const Btn = ({ mode, format }: { mode: "full" | "summary"; format: "csv" | "json" }) => (
    <button className="sm" disabled={!!busy} onClick={() => download(mode, format)}>{format.toUpperCase()}</button>
  );
  return (
    <div className="card">
      <h2>Exportar resultados</h2>
      <div className="row between"><span><b>Resumida</b> <span className="muted">chave + point</span></span><span className="row"><Btn mode="summary" format="csv" /><Btn mode="summary" format="json" /></span></div>
      <div className="row between" style={{ marginTop: 6 }}><span><b>Completa</b> <span className="muted">card, votos, média…</span></span><span className="row"><Btn mode="full" format="csv" /><Btn mode="full" format="json" /></span></div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}
