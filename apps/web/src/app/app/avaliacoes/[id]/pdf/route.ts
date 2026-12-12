import { NextResponse } from "next/server";
import { saude } from "@/lib/dados";
import { gerarPdf } from "@/lib/pdf/gerar";
import { carregarResumo } from "@/lib/resultados";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { error } = await (await saude()).rpc("registrar_exportacao", { p_avaliacao: id });
  if (error) return NextResponse.json({ erro: error.message }, { status: 403 });
  const dados = await carregarResumo(id);
  if (!dados) return NextResponse.json({ erro: "Avaliação não encontrada" }, { status: 404 });
  const pdf = await gerarPdf(dados.resumo);
  const nome = `avaliacao-${(dados.resumo.cabecalho.data ?? "").replace(/\//g, "-")}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nome}"`,
      "cache-control": "private, no-store",
    },
  });
}
