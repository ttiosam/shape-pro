import Link from "next/link";
import { ComparacaoAvaliacoes } from "@/components/ComparacaoAvaliacoes";
import { carregarComparacao } from "@/lib/comparacao";

export const dynamic = "force-dynamic";

export default async function CompararMinhas({ searchParams }: { searchParams: Promise<{ de?: string; para?: string }> }) {
  const { de, para } = await searchParams;
  const c = await carregarComparacao(undefined, de, para);
  return (
    <main>
      <div className="linha" style={{ marginBottom: 8 }}>
        <Link className="botao secundario" href="/app/avaliacoes">
          Minhas avaliações
        </Link>
        <Link className="botao secundario" href="/app/evolucao">
          Minha evolução
        </Link>
      </div>
      <h1>Comparar avaliações</h1>
      <ComparacaoAvaliacoes c={c} acao="/app/avaliacoes/comparar" />
    </main>
  );
}
