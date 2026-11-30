import type { Session } from "./types";

export type ExportMode = "full" | "summary";
export type ExportFormat = "csv" | "json";

const SUMMARY_COLS = ["key", "point"];
const FULL_COLS = ["key", "type", "title", "description", "parent_key", "parent_title", "status", "estimate", "in_sprint", "average", "median", "anonymous", "votes", "closed_at"];

type Row = Record<string, string | number | boolean | null>;

function summaryRows(s: Session): Row[] {
  // chave do card e point (estimativa final definida pelo agilista)
  return s.items.map((i) => ({ key: i.key ?? i.title, point: i.estimate ?? "" }));
}

function fullRows(s: Session): Row[] {
  const names = new Map(s.participants.map((p) => [p.id, p.name]));
  return s.items.map((i) => {
    const r = i.result;
    const votes = r
      ? Object.entries(r.votes).map(([pid, v]) => (r.anonymous ? v : `${names.get(pid) ?? "?"}=${v}`))
      : [];
    return {
      key: i.key ?? "",
      type: i.type ?? "",
      title: i.title,
      description: i.description,
      parent_key: i.parent?.key ?? "",
      parent_title: i.parent?.title ?? "",
      status: i.status,
      estimate: i.estimate ?? "",
      in_sprint: s.plan?.selected.includes(i.id) ? "sim" : "não",
      average: r?.average ?? null,
      median: r?.median ?? null,
      anonymous: r ? r.anonymous : null,
      votes: votes.join("; "),
      closed_at: r ? new Date(r.closedAt).toISOString() : "",
    };
  });
}

const cell = (v: unknown) => {
  const t = v == null ? "" : String(v);
  return /[",;\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function buildExport(s: Session, mode: ExportMode, format: ExportFormat) {
  const rows = mode === "summary" ? summaryRows(s) : fullRows(s);
  const base = `${s.name.replace(/[^\w-]+/g, "_")}-${mode === "summary" ? "resumo" : "completo"}`;
  if (format === "json") {
    const body =
      mode === "full"
        ? JSON.stringify(
            s.items.map((i, n) => ({
              ...rows[n],
              votes: i.result
                ? Object.entries(i.result.votes).map(([pid, value]) => ({
                    participant: i.result!.anonymous ? null : (s.participants.find((p) => p.id === pid)?.name ?? null),
                    value,
                  }))
                : [],
            })),
            null,
            2,
          )
        : JSON.stringify(rows, null, 2);
    return { body, type: "application/json", filename: `${base}.json` };
  }
  const cols = mode === "summary" ? SUMMARY_COLS : FULL_COLS;
  const lines = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))];
  return { body: "\uFEFF" + lines.join("\r\n"), type: "text/csv; charset=utf-8", filename: `${base}.csv` };
}
