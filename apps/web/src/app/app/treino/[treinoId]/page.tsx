import Link from "next/link";
import { redirect } from "next/navigation";
import { programaAtual } from "../dados";
import { Execucao } from "./Execucao";

export const dynamic = "force-dynamic";

export default async function ExecutarTreino({ params }: { params: Promise<{ treinoId: string }> }) {
  const { treinoId } = await params;
  const programa = await programaAtual();
  const treino = programa?.treinos.find((t) => t.id === treinoId);
  if (!programa || !treino) redirect("/app/treino");
  return (
    <main>
      <Link href="/app/treino" className="voltar">← Voltar para o programa</Link>
      <h1>{treino.nome}</h1>
      <p className="suave">
        {programa.nome} · prescrito por {programa.assinatura_nome} · CREF {programa.assinatura_cref}
      </p>
      {treino.observacoes && <p className="aviso">{treino.observacoes}</p>}
      <Execucao treino={treino} />
    </main>
  );
}
