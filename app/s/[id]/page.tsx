"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewItem } from "@/lib/types";

type Api = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; data?: any }>;

export default function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [view, setView] = useState<View | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [locked, setLocked] = useState(false);
  const tokens = useRef<{ fac: string | null; part: string | null }>({ fac: null, part: null });

  const headers = useCallback(() => {
    const h: Record<string, string> = {};
    if (tokens.current.fac) h["x-facilitator-token"] = tokens.current.fac;
    if (tokens.current.part) h["x-participant-token"] = tokens.current.part;
    return h;
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/sessions/${id}`, { headers: headers(), cache: "no-store" });
    if (res.status === 404) return setNotFound(true);
    if (res.status === 401) return setLocked(true);
    if (res.ok) {
      setLocked(false);
      setView(await res.json());
    }
  }, [id, headers]);

  useEffect(() => {
    try {
      tokens.current.fac = localStorage.getItem(`pp:fac:${id}`);
      tokens.current.part = localStorage.getItem(`pp:part:${id}`);
    } catch {}
    refresh();
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [id, refresh]);

  const api: Api = async (body) => {
    const res = await fetch(`/api/sessions/${id}/action`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (res.status === 401) setLocked(true);
    if (!res.ok) return { ok: false, error: j.error };
    if (j.participantToken) {
      tokens.current.part = j.participantToken;
      localStorage.setItem(`pp:part:${id}`, j.participantToken);
    }
    setView(j.view);
    return { ok: true, data: j };
  };

  if (notFound) return <div className="wrap"><h1>Sessão não encontrada ou expirada</h1><a href="/">Criar nova sessão</a></div>;
  if (locked) return <Unlock id={id} onDone={refresh} />;
  if (!view) return <div className="wrap muted">Carregando…</div>;

  return (
    <div className="wrap">
      <Header view={view} />
      {view.role === "facilitator" && <Facilitator view={view} api={api} />}
      {view.role === "participant" && <Participant view={view} api={api} />}
      {view.role === "guest" && <Join view={view} api={api} />}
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

function ItemHead({ item }: { item: ViewItem }) {
  const label = { pending: "Pendente", voting: "Votando", done: "Concluído" }[item.status];
  return (
    <div className="row between">
      <div className="row">
        <span className={`badge ${item.status}`}>{label}</span>
        {item.key && <b>{item.key}</b>}
        <h3>{item.title}</h3>
      </div>
    </div>
  );
}

/* ---------------- Participant ---------------- */
function Participant({ view, api }: { view: View; api: Api }) {
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const round = view.round;
  useEffect(() => setSel(null), [round?.itemId]);
  const current = round && view.items.find((i) => i.id === round.itemId);

  return (
    <>
      {current && round && (
        <div className="card" style={{ border: "2px solid var(--warn)" }}>
          <span className="badge voting">Votação aberta{round.anonymous ? " · anônima" : ""}</span>
          <h2 style={{ marginTop: 8 }}>{current.key && `${current.key} – `}{current.title}</h2>
          {current.description && <p className="desc">{current.description}</p>}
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
        </div>
      )}
      <h2>Backlog (por prioridade)</h2>
      {view.items.length === 0 && <p className="muted">Nenhum item ainda.</p>}
      {view.items.map((it, n) => (
        <div key={it.id} className={`item ${it.status === "voting" ? "voting" : ""}`}>
          <ItemHead item={it} />
          <span className="muted">#{n + 1}</span>
          {it.description && <p className="desc">{it.description}</p>}
          {it.status === "done" && <Consolidated item={it} view={view} />}
        </div>
      ))}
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
            <div className="row between">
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
        {view.items.length === 0 && <p className="muted">Adicione itens manualmente ou importe um JSON do Jira ao lado →</p>}
        {view.items.map((it, n) => (
          <FacItem key={it.id} item={it} n={n} view={view} run={run} anon={anon} />
        ))}
      </div>

      <div>
        <AddItem run={run} />
        <ImportJira run={run} />
        <Scores view={view} run={run} />
        <People view={view} run={run} />
      </div>
    </div>
  );
}

function FacItem({ item, n, view, run, anon }: { item: ViewItem; n: number; view: View; run: (b: Record<string, unknown>) => Promise<unknown>; anon: boolean }) {
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState(item.title);
  const [d, setD] = useState(item.description);
  const r = item.result;
  return (
    <div className={`item ${item.status === "voting" ? "voting" : ""}`}>
      <div className="row between">
        <ItemHead item={item} />
        <div className="row">
          <button className="sm" onClick={() => run({ type: "moveItem", id: item.id, dir: "up" })} disabled={n === 0}>↑</button>
          <button className="sm" onClick={() => run({ type: "moveItem", id: item.id, dir: "down" })} disabled={n === view.items.length - 1}>↓</button>
          <button className="sm" onClick={() => setEdit(!edit)}>✎</button>
          <button className="sm danger" onClick={() => confirm("Remover item?") && run({ type: "removeItem", id: item.id })}>✕</button>
        </div>
      </div>
      {edit ? (
        <>
          <input value={t} onChange={(e) => setT(e.target.value)} style={{ marginTop: 8 }} />
          <textarea value={d} onChange={(e) => setD(e.target.value)} style={{ marginTop: 6 }} />
          <button className="sm pri" onClick={async () => { await run({ type: "updateItem", id: item.id, title: t, description: d }); setEdit(false); }}>Salvar</button>
        </>
      ) : (
        item.description && <p className="desc">{item.description}</p>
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
  return (
    <div className="card">
      <h2>Novo item</h2>
      <input placeholder="Chave (ex.: PROJ-123, opcional)" value={key} onChange={(e) => setKey(e.target.value)} />
      <input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} style={{ marginTop: 6 }} />
      <textarea placeholder="Descrição" value={desc} onChange={(e) => setDesc(e.target.value)} style={{ marginTop: 6 }} />
      <button className="pri" disabled={!title.trim()} style={{ marginTop: 8 }}
        onClick={async () => {
          const r = await run({ type: "addItem", key, title, description: desc });
          if (r.ok) { setKey(""); setTitle(""); setDesc(""); }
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
  return (
    <div className="card">
      <h2>Participantes ({view.participants.length})</h2>
      {view.participants.map((p) => (
        <div key={p.id} className="row between" style={{ marginBottom: 4 }}>
          <span>{p.name} <span className="muted">{p.claimed ? "· conectado" : "· aguardando"}</span></span>
          <span className="row">
            {p.claimed && <button className="sm" title="Liberar o nome para outra pessoa" onClick={() => run({ type: "releaseParticipant", id: p.id })}>liberar</button>}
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
