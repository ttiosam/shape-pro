import { NextResponse } from "next/server";
import { gerarPdf } from "@/lib/pdf/gerar";
import { carregarCompartilhado } from "@/lib/resultados";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const dados = await carregarCompartilhado(token);
  if (!dados) return NextResponse.json({ erro: "Link inválido ou expirado" }, { status: 404 });
  const pdf = await gerarPdf(dados.resumo);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": 'inline; filename="avaliacao.pdf"',
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
