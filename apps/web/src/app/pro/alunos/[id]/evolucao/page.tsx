import Link from "next/link";
import { PainelEvolucao } from "@/components/PainelEvolucao";

export const dynamic = "force-dynamic";

export default async function EvolucaoAluno({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main>
      <Link href={`/pro/alunos/${id}`} className="voltar">← Voltar ao aluno</Link>
      <h1>Evolução</h1>
      <PainelEvolucao alunoId={id} />
    </main>
  );
}
