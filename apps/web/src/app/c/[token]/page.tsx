import type { Metadata } from "next";
import { ResumoAvaliacao } from "@/components/ResumoAvaliacao";
import { carregarCompartilhado } from "@/lib/resultados";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Avaliação física compartilhada", robots: { index: false, follow: false } };

export default async function Compartilhado({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const dados = await carregarCompartilhado(token);
  if (!dados) {
    return (
      <main>
        <h1>Link inválido ou expirado</h1>
        <p className="suave">Peça um novo link para quem compartilhou a avaliação com você.</p>
      </main>
    );
  }
  return (
    <main>
      <p className="suave nao-imprimir">
        Link válido até {new Date(dados.expiraEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.{" "}
        <a href={`/c/${token}/pdf`}>Baixar PDF</a>
      </p>
      <ResumoAvaliacao resumo={dados.resumo} />
    </main>
  );
}
