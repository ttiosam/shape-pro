import Link from "next/link";
import { redirect } from "next/navigation";
import { saude, treinoCatalogo } from "@/lib/dados";
import type { EstruturaPrograma } from "@/lib/treino";
import { textoMeta, type Ciclo } from "@/lib/ciclo";
import { EditorPrograma, type ExercicioOpcao, type MetodoOpcao } from "./EditorPrograma";

export const dynamic = "force-dynamic";

interface ProgramaLido extends EstruturaPrograma {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  status: "rascunho" | "publicado" | "arquivado";
  publicado_em: string | null;
  assinatura_nome: string | null;
  assinatura_cref: string | null;
}

export default async function Programa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await saude();
  const { data, error } = await db.rpc("ler_programa", { p_programa: id });
  if (error || !data) redirect("/pro");
  const p = data as ProgramaLido;
  const cat = await treinoCatalogo();
  const [{ data: exercicios }, { data: metodos }, { data: alunos }, { data: cicloR }] = await Promise.all([
    cat.from("exercicio").select("id, nome, grupo, equipamento").eq("ativo", true).order("nome"),
    cat.from("metodo_serie").select("codigo, nome, descricao, agrupa").order("ordem"),
    db.rpc("meus_alunos"),
    db.rpc("ciclo_atual", { p_aluno: p.aluno_id }),
  ]);
  const ciclo = cicloR as Ciclo | null;
  const dataBr = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("pt-BR", { timeZone: iso.length === 10 ? "UTC" : "America/Sao_Paulo" });

  const estrutura: EstruturaPrograma = {
    nome: p.nome,
    objetivo: p.objetivo,
    inicio: p.inicio,
    fim: p.fim,
    observacoes: p.observacoes,
    treinos: (p.treinos ?? []).map((t) => ({
      nome: t.nome,
      dias_semana: t.dias_semana ?? [],
      observacoes: t.observacoes,
      exercicios: t.exercicios.map((e) => ({
        exercicio_id: e.exercicio_id,
        alternativo_id: e.alternativo_id,
        metodo: e.metodo,
        grupo: e.grupo,
        series: e.series,
        repeticoes: e.repeticoes,
        carga_kg: e.carga_kg == null ? null : Number(e.carga_kg),
        descanso_s: e.descanso_s,
        cadencia: e.cadencia,
        observacoes: e.observacoes,
      })),
    })),
    aerobicos: (p.aerobicos ?? []).map((a) => ({
      nome: a.nome,
      modalidade: a.modalidade,
      dias_semana: a.dias_semana ?? [],
      blocos: a.blocos ?? [],
      observacoes: a.observacoes,
    })),
  };

  return (
    <main>
      <Link href={`/pro/alunos/${p.aluno_id}`} className="voltar">← Voltar para {p.aluno_nome}</Link>
      {ciclo && (
        <section className="cartao" style={{ margin: "12px 0" }}>
          <strong>Base: avaliação de {dataBr(ciclo.avaliacao.realizada_em)}</strong>
          <p className="suave pequeno" style={{ margin: "4px 0" }}>
            {p.status === "rascunho"
              ? "Ao publicar, este treino fica ligado à avaliação assinada mais recente do aluno."
              : "Treino publicado; para ajustar depois de uma nova avaliação, crie uma nova versão."}{" "}
            Reavaliação prevista para {dataBr(ciclo.proxima_reavaliacao)}.
          </p>
          {ciclo.metas.length > 0 ? (
            <ul className="pequeno" style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {ciclo.metas.map((m) => (
                <li key={m.ordem}>{textoMeta(m)}</li>
              ))}
            </ul>
          ) : (
            <p className="suave pequeno" style={{ margin: 0 }}>
              Sem metas no ciclo. <Link href={`/pro/alunos/${p.aluno_id}#metas`}>Definir metas</Link>
            </p>
          )}
        </section>
      )}
      <EditorPrograma
        id={id}
        alunoId={p.aluno_id}
        status={p.status}
        assinatura={p.assinatura_nome ? `${p.assinatura_nome} · CREF ${p.assinatura_cref}` : null}
        publicadoEm={p.publicado_em}
        inicial={estrutura}
        exercicios={(exercicios ?? []) as ExercicioOpcao[]}
        metodos={(metodos ?? []) as MetodoOpcao[]}
        alunos={((alunos ?? []) as { aluno_id: string; nome: string; consentimento_saude: boolean }[]).filter((a) => a.consentimento_saude)}
      />
    </main>
  );
}
