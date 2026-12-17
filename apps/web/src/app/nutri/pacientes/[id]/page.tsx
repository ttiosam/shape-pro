import Link from "next/link";
import { redirect } from "next/navigation";
import { PainelEvolucao } from "@/components/PainelEvolucao";
import { saude } from "@/lib/dados";
import { formatarTempo } from "@/lib/treino";
import { textoRegistro } from "@/lib/regras";

export const dynamic = "force-dynamic";

export default async function Paciente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await saude();
  const { data: pacientes } = await db.rpc("meus_pacientes");
  const p = ((pacientes ?? []) as { aluno_id: string; nome: string; idade: number; sexo: string }[]).find((x) => x.aluno_id === id);
  if (!p) redirect("/nutri");
  const [avaliacoes, programas, execucoes] = await Promise.all([
    db.rpc("listar_avaliacoes", { p_aluno: id }),
    db.rpc("listar_programas", { p_aluno: id }),
    db.rpc("historico_execucoes", { p_aluno: id, p_limite: 15 }),
  ]);
  return (
    <main>
      <Link href="/nutri" className="voltar">← Meus pacientes</Link>
      <h1>{p.nome}</h1>
      <p className="suave">
        {p.idade} anos · {p.sexo} · somente leitura
      </p>

      <h2>Avaliações</h2>
      <table>
        <tbody>
          {((avaliacoes.data ?? []) as { id: string; assinada_em: string; origem: string; assinatura_nome: string; assinatura_cref: string }[]).map((a) => (
            <tr key={a.id}>
              <td>{new Date(a.assinada_em).toLocaleDateString("pt-BR")}</td>
              <td>
                {a.origem} · {a.assinatura_nome} · {textoRegistro(a.assinatura_cref)}
              </td>
              <td>
                <Link href={`/app/avaliacoes/${a.id}`}>Resultado</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Evolução</h2>
      <PainelEvolucao alunoId={id} />

      <h2>Treino</h2>
      <ul>
        {((programas.data ?? []) as { id: string; nome: string; status: string; publicado_em: string | null }[]).map((g) => (
          <li key={g.id}>
            {g.nome} · {g.status}
            {g.publicado_em && ` desde ${new Date(g.publicado_em).toLocaleDateString("pt-BR")}`}
          </li>
        ))}
      </ul>
      <table>
        <tbody>
          {((execucoes.data ?? []) as { id: string; iniciada_em: string; treino_nome: string; series: number; duracao_s: number | null }[]).map((x) => (
            <tr key={x.id}>
              <td>{new Date(x.iniciada_em).toLocaleDateString("pt-BR")}</td>
              <td>{x.treino_nome}</td>
              <td>
                {x.series} séries{x.duracao_s != null && ` · ${formatarTempo(x.duracao_s)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
