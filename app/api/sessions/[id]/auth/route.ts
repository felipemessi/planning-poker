import { NextResponse } from "next/server";
import { getSession } from "@/lib/store";
import { grantAccess, verifyPassword } from "@/lib/auth";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession((await params).id);
  if (!s) return NextResponse.json({ error: "Sessão não encontrada ou expirada" }, { status: 404 });
  const { password } = await req.json();
  if (!(await verifyPassword(String(password ?? ""), s.passwordHash)))
    return NextResponse.json({ error: "Senha incorreta" }, { status: 403 });
  await grantAccess(s);
  return NextResponse.json({ ok: true });
}
