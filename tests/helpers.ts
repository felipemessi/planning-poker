import { vi } from "vitest";

/** Minimal in-memory stand-in for the supabase client used by lib/store.ts */
export function fakeSupabase() {
  const rows = new Map<string, any>();
  const builder = (op: string, payload?: any) => {
    const filters: [string, string, any][] = [];
    const b: any = {
      select: () => (op === "update" ? b : b),
      eq: (c: string, v: any) => (filters.push(["eq", c, v]), b),
      lt: (c: string, v: any) => (filters.push(["lt", c, v]), b),
      maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
      then: (res: any, rej: any) => run().then(res, rej),
    };
    const match = () =>
      [...rows.values()].filter((r) =>
        filters.every(([k, c, v]) => (k === "eq" ? r[c] === v : String(r[c]) < String(v))),
      );
    const run = async () => {
      if (op === "insert") {
        rows.set(payload.id, { version: 1, created_at: new Date().toISOString(), ...payload });
        return { data: null, error: null };
      }
      const m = match();
      if (op === "delete") m.forEach((r) => rows.delete(r.id));
      if (op === "update") m.forEach((r) => Object.assign(r, structuredClone(payload)));
      return { data: m.map((r) => ({ id: r.id })), error: null };
    };
    return b;
  };
  const client = {
    from: () => ({
      select: (..._a: any[]) => builder("select"),
      insert: (p: any) => builder("insert", structuredClone(p)),
      update: (p: any) => builder("update", p),
      delete: () => builder("delete"),
    }),
  };
  // select() must return deep copies so mutate() cannot change "stored" data in place
  const orig = client.from;
  client.from = () => {
    const f = orig();
    const sel = f.select;
    f.select = (...a: any[]) => {
      const b = sel(...a);
      const ms = b.maybeSingle;
      b.maybeSingle = async () => {
        const r = await ms();
        return { ...r, data: r.data ? structuredClone(r.data) : null };
      };
      return b;
    };
    return f;
  };
  return { client, rows };
}

export function fakeCookies() {
  const jar = new Map<string, string>();
  return {
    jar,
    store: {
      get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
      set: (n: string, v: string) => void jar.set(n, v),
    },
  };
}

export const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

export const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x", { method: "POST", body: JSON.stringify(body), headers });
export const get = (headers: Record<string, string> = {}) => new Request("http://x", { headers });
export { vi };
