"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/useSession";
import { pointsOf } from "@/lib/points";
import { Backlog } from "@/components/Backlog";

export default function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { view, api, notFound, locked } = useSession(id);
  const [cap, setCap] = useState("");
  const [capDirty, setCapDirty] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (locked) router.replace(`/s/${id}`);
  }, [locked, id, router]);
  useEffect(() => {
    if (view && !capDirty) setCap(view.plan.capacity?.toString() ?? "");
  }, [view, capDirty]);

  if (notFound) return <div className="wrap"><h1>Sessão não encontrada ou expirada</h1></div>;
  if (!view) return <div className="wrap muted">Carregando…</div>;

  const fac = view.role === "facilitator";
  const { selected, capacity, ready } = view.plan;
  const sel = new Set(selected);
  const total = view.items.filter((i) => sel.has(i.id)).reduce((s, i) => s + (pointsOf(i) ?? 0), 0);
  const unestimated = view.items.filter((i) => sel.has(i.id) && pointsOf(i) === null).length;
  const over = capacity !== null && total > capacity;
  const pct = capacity ? Math.min(100, (total / capacity) * 100) : 0;
  const total_all = view.items.reduce((s, i) => s + (pointsOf(i) ?? 0), 0);

  const run = async (b: Record<string, unknown>) => {
    const r = await api({ type: "setPlan", ...b });
    setErr(r.ok ? "" : (r.error ?? ""));
  };
  const toggle = (itemId: string) =>
    run({ selected: sel.has(itemId) ? selected.filter((x) => x !== itemId) : [...selected, itemId] });

  // preenche por prioridade até o limite
  const autoFill = () => {
    const ids: string[] = [];
    let acc = 0;
    for (const i of view.items) {
      const p = pointsOf(i);
      if (p === null) continue;
      if (capacity !== null && acc + p > capacity) continue;
      acc += p;
      ids.push(i.id);
    }
    run({ selected: ids });
  };

  return (
    <div className="wrap">
      <div className="row between" style={{ marginBottom: 16 }}>
        <h1>📋 Planejamento da sprint · {view.name}</h1>
        <Link href={`/s/${id}`}><button>← Voltar à sessão</button></Link>
      </div>

      {!ready && (
        <div className="card">
          Ainda há itens sem votação. {fac ? "Volte à sessão e conclua as votações para liberar o planejamento." : "Aguarde o agilista."}
        </div>
      )}
      {view.role === "guest" && <div className="card">Entre na sessão para ver o planejamento.</div>}

      <div className="card">
        <div className="row between">
          <label className="row" style={{ margin: 0 }}>
            Limite de pontos do time
            <input
              type="number"
              min={0}
              style={{ width: 110 }}
              disabled={!fac}
              value={cap}
              onChange={(e) => { setCap(e.target.value); setCapDirty(true); }}
              onBlur={async () => { await run({ capacity: cap === "" ? null : Number(cap) }); setCapDirty(false); }}
            />
          </label>
          <b style={{ fontSize: 20, color: over ? "var(--danger)" : undefined }}>
            {total} {capacity !== null && `/ ${capacity}`} pts
          </b>
        </div>
        <div className={`progress ${over ? "over" : ""}`}><div style={{ width: `${pct}%` }} /></div>
        <div className="row between">
          <span className="muted">
            {selected.length} de {view.items.length} itens na sprint
            {capacity !== null && !over && ` · restam ${capacity - total} pts`}
            {over && ` · ${total - capacity!} pts acima do limite`}
            {` · total do backlog: ${total_all} pts`}
          </span>
          {fac && (
            <span className="row">
              <button className="sm" onClick={autoFill}>Preencher por prioridade</button>
              <button className="sm" onClick={() => run({ selected: [] })}>Limpar</button>
            </span>
          )}
        </div>
        {unestimated > 0 && <div className="err">{unestimated} item(ns) selecionado(s) sem estimativa (contam 0 pts).</div>}
        {over && <div className="err">O limite do time foi ultrapassado.</div>}
        {err && <div className="err">{err}</div>}
      </div>

      <Backlog
        items={view.items}
        render={(it) => {
          const p = pointsOf(it);
          const on = sel.has(it.id);
          return (
            <label className="item plan-item" style={{ cursor: fac ? "pointer" : "default", borderColor: on ? "var(--ok)" : undefined, margin: "0 0 10px" }}>
              <input type="checkbox" checked={on} disabled={!fac} onChange={() => toggle(it.id)} />
              <div style={{ flex: 1 }}>
                <div className="row">
                  {it.key && <b>{it.key}</b>}
                  {it.type && <span className="badge">{it.type}</span>}
                  <span>{it.title}</span>
                </div>
                {it.parent && <div className="muted">↑ Pai: {it.parent.key && <b>{it.parent.key}</b>} {it.parent.title}</div>}
              </div>
              <span className="badge" style={p === null ? { color: "var(--danger)" } : { fontWeight: 700 }}>
                {p === null ? "sem estimativa" : `${p} pts`}
              </span>
            </label>
          );
        }}
      />
    </div>
  );
}
