import { randomUUID } from "crypto";
import type { Item } from "./types";

/** Atlassian Document Format (or plain string) -> plain text */
function adfToText(node: unknown): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[]; attrs?: { text?: string } };
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  if (n.type === "mention" || n.type === "emoji") return n.attrs?.text ?? "";
  const inner = (n.content ?? []).map(adfToText);
  switch (n.type) {
    case "paragraph":
    case "heading":
    case "codeBlock":
    case "blockquote":
      return inner.join("") + "\n";
    case "listItem":
      return "• " + inner.join("").trim() + "\n";
    default:
      return inner.join("");
  }
}

function parseParent(raw: unknown): { key?: string; title?: string } | undefined {
  if (!raw) return undefined;
  if (typeof raw === "string") return raw.trim() ? { key: raw.trim() } : undefined;
  if (typeof raw !== "object") return undefined;
  const p = raw as Record<string, unknown>;
  const pf = (p.fields ?? {}) as Record<string, unknown>;
  const key = typeof p.key === "string" && p.key.trim() ? p.key.trim() : undefined;
  const title = adfToText(pf.summary ?? p.title ?? p.summary).trim() || undefined;
  return key || title ? { ...(key ? { key } : {}), ...(title ? { title } : {}) } : undefined;
}

/**
 * Accepts: Jira search result ({issues:[...]}), a single issue, an array of issues,
 * or simple objects like {title, description}.
 */
export function parseJira(raw: unknown): Omit<Item, "id" | "status">[] {
  let list: unknown[];
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === "object" && Array.isArray((raw as { issues?: unknown[] }).issues))
    list = (raw as { issues: unknown[] }).issues;
  else list = [raw];

  const out: Omit<Item, "id" | "status">[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const f = (e.fields ?? e) as Record<string, unknown>;
    const title = adfToText(f.summary ?? f.title ?? e.title).trim();
    if (!title) continue;
    const description = adfToText(f.description ?? e.description).trim();
    const key = typeof e.key === "string" ? e.key : undefined;
    const parent = parseParent(f.parent ?? e.parent);
    out.push({ key, title, description, ...(parent ? { parent } : {}) });
  }
  return out;
}

export const newId = () => randomUUID();
