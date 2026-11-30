"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "./types";

export type Api = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; data?: any }>;

/** Carrega a sessão, atualiza a cada 1,5 s e expõe `api` para as ações. */
export function useSession(id: string) {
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
    const res = await fetch(`/api/sessions/${id}/action`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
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

  return { view, api, notFound, locked, refresh };
}
