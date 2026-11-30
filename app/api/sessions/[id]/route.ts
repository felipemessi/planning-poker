import { NextResponse } from "next/server";
import { getSession, toView } from "@/lib/store";
import { hasAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession((await params).id);
  if (!s) return NextResponse.json({ error: "Sessão não encontrada ou expirada" }, { status: 404 });
  if (!(await hasAccess(s))) return NextResponse.json({ error: "locked" }, { status: 401 });
  return NextResponse.json(
    toView(s, req.headers.get("x-facilitator-token"), req.headers.get("x-participant-token")),
  );
}
