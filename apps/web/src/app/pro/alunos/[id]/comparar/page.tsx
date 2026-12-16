import Link from "next/link";
import { ComparacaoAvaliacoes } from "@/components/ComparacaoAvaliacoes";
import { carregarComparacao } from "@/lib/comparacao";

export const dynamic = "force-dynamic";

export default async function CompararAluno({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ de?: string; para?: string }>;
}) {
  const { id } = await params;
  const { de, para } = await searchParams;
  const c = await carregarComparacao(id, de, para);
  return (
    <main>
      <div className="linha" style={{ marginBottom: 8 }}>
        <Link className="botao secundario" href={`/pro/alunos/${id}`}>
          Voltar ao aluno
        </Link>
        <Link className="botao secundario" href={`/pro/alunos/${id}/evolucao`}>
          Gráficos de evolução
        </Link>
        {c.depois && (
          <a className="botao secundario" href={`/app/avaliacoes/${c.depois.id}/pdf`}>
            PDF da avaliação mais recente
          </a>
        )}
      </div>
      <h1>Histórico e comparação</h1>
      <ComparacaoAvaliacoes c={c} acao={`/pro/alunos/${id}/comparar`} />
    </main>
  );
}
