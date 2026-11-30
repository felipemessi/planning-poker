"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const PRESETS: Record<string, string> = {
  Fibonacci: "0, 1, 2, 3, 5, 8, 13, 21, ?, ☕",
  "Fibonacci curta": "1, 2, 3, 5, 8, 13",
  "Camisetas": "PP, P, M, G, GG",
  "Potências de 2": "1, 2, 4, 8, 16, 32",
};

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [scores, setScores] = useState(PRESETS.Fibonacci);
  const [people, setPeople] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        name,
        password,
        scores: scores.split(/[,\n]/),
        participants: people.split(/[,\n]/),
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      setErr(j.error);
      setBusy(false);
      return;
    }
    localStorage.setItem(`pp:fac:${j.id}`, j.facilitatorToken);
    router.push(`/s/${j.id}`);
  }

  return (
    <div className="wrap" style={{ maxWidth: 640 }}>
      <h1>🃏 Planning Poker</h1>
      <p className="muted">Crie uma sessão como agilista. Depois você adiciona o backlog e compartilha o link e a senha com o time. Os dados são apagados após 30 dias.</p>
      <div className="card">
        <label>Nome da sessão</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 42 – Refinamento" />
        <label>Senha da sessão (o time acessa pelo link + senha)</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <label>Pontuações disponíveis (separadas por vírgula)</label>
        <input value={scores} onChange={(e) => setScores(e.target.value)} />
        <div className="row" style={{ marginTop: 6 }}>
          {Object.entries(PRESETS).map(([k, v]) => (
            <button key={k} className="sm" onClick={() => setScores(v)}>{k}</button>
          ))}
        </div>
        <label>Participantes (um por linha ou separados por vírgula)</label>
        <textarea value={people} onChange={(e) => setPeople(e.target.value)} placeholder={"Ana\nBruno\nCarla"} />
        {err && <div className="err">{err}</div>}
        <div style={{ marginTop: 12 }}>
          <button className="pri" onClick={create} disabled={busy}>Criar sessão</button>
        </div>
      </div>
    </div>
  );
}
