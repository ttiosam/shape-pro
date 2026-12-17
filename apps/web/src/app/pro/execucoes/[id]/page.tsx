import Link from "next/link";
import { redirect } from "next/navigation";
import { RelatorioTreino, type Relatorio } from "@/components/RelatorioTreino";
import { saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function RelatorioExecucao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data, error } = await (await saude()).rpc("relatorio_execucao", { p_execucao: id });
  if (error || !data) redirect("/pro");
  const r = data as Relatorio;
  return (
    <main>
      <Link href={`/pro/alunos/${r.aluno_id}`} className="voltar">← Voltar para {r.aluno_nome}</Link>
      <h1>
        {r.treino_nome} · {r.aluno_nome}
      </h1>
      <RelatorioTreino r={r} />
      <p className="linha" style={{ marginTop: 16 }}>
        <Link className="botao secundario" href={`/pro/chat/${r.aluno_id}`}>
          Mandar mensagem
        </Link>
      </p>
    </main>
  );
}
