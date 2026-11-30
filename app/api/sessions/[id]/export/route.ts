import { NextResponse } from "next/server";
import { getSession } from "@/lib/store";
import { hasAccess } from "@/lib/auth";
import { buildExport, type ExportFormat, type ExportMode } from "@/lib/export";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession((await params).id);
  if (!s) return NextResponse.json({ error: "Sessão não encontrada ou expirada" }, { status: 404 });
  if (!(await hasAccess(s))) return NextResponse.json({ error: "locked" }, { status: 401 });
  if (req.headers.get("x-facilitator-token") !== s.facilitatorToken)
    return NextResponse.json({ error: "Apenas o agilista pode exportar" }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const mode: ExportMode = q.get("mode") === "summary" ? "summary" : "full";
  const format: ExportFormat = q.get("format") === "json" ? "json" : "csv";
  const out = buildExport(s, mode, format);
  return new NextResponse(out.body, {
    headers: {
      "content-type": out.type,
      "content-disposition": `attachment; filename="${out.filename}"`,
    },
  });
}
