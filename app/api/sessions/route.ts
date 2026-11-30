import { NextResponse } from "next/server";
import { createSession } from "@/lib/store";
import { grantAccess, hashPassword } from "@/lib/auth";

export async function POST(req: Request) {
  const b = await req.json();
  const clean = (a: unknown) =>
    Array.isArray(a) ? [...new Set(a.map((x) => String(x).trim()).filter(Boolean))] : [];
  const scores = clean(b.scores);
  if (!scores.length) return NextResponse.json({ error: "Defina ao menos uma pontuação" }, { status: 400 });
  const password = String(b.password ?? "");
  if (password.length < 4) return NextResponse.json({ error: "A senha deve ter ao menos 4 caracteres" }, { status: 400 });
  const s = await createSession(String(b.name ?? "").trim(), scores, clean(b.participants), await hashPassword(password));
  await grantAccess(s);
  return NextResponse.json({ id: s.id, facilitatorToken: s.facilitatorToken });
}
