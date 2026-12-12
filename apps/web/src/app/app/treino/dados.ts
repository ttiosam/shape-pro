import "server-only";
import { saude, urlMidia } from "@/lib/dados";
import type { BlocoAerobico } from "@/lib/treino";

export interface Exercicio {
  nome: string;
  grupo: string;
  equipamento: string | null;
  instrucoes: string | null;
  midia_path: string | null;
  midia_url?: string | null;
}
export interface ExercicioDoTreino {
  id: string;
  metodo: string;
  metodo_nome: string;
  grupo: number;
  series: number;
  repeticoes: string;
  carga_kg: number | null;
  descanso_s: number;
  cadencia: string | null;
  observacoes: string | null;
  exercicio: Exercicio;
  alternativo: Exercicio | null;
  ultima_carga: number | null;
}
export interface TreinoDoPrograma {
  id: string;
  nome: string;
  dias_semana: number[];
  observacoes: string | null;
  exercicios: ExercicioDoTreino[];
}
export interface ProgramaDoAluno {
  id: string;
  nome: string;
  objetivo: string | null;
  inicio: string | null;
  fim: string | null;
  observacoes: string | null;
  publicado_em: string | null;
  assinatura_nome: string | null;
  assinatura_cref: string | null;
  treinos: TreinoDoPrograma[];
  aerobicos: { id: string; nome: string; modalidade: string; dias_semana: number[]; blocos: BlocoAerobico[]; observacoes: string | null }[];
}

const comUrl = (e: Exercicio | null): Exercicio | null => (e ? { ...e, midia_url: urlMidia(e.midia_path) } : null);

/** Programa publicado do aluno logado, com URLs de mídia e números normalizados. */
export async function programaAtual(): Promise<ProgramaDoAluno | null> {
  const db = await saude();
  const { data: lista } = await db.rpc("listar_programas");
  const atual = ((lista ?? []) as { id: string; status: string }[]).find((p) => p.status === "publicado");
  if (!atual) return null;
  const { data, error } = await db.rpc("ler_programa", { p_programa: atual.id });
  if (error || !data) return null;
  const p = data as ProgramaDoAluno;
  return {
    ...p,
    treinos: p.treinos.map((t) => ({
      ...t,
      dias_semana: t.dias_semana ?? [],
      exercicios: t.exercicios.map((e) => ({
        ...e,
        carga_kg: e.carga_kg == null ? null : Number(e.carga_kg),
        ultima_carga: e.ultima_carga == null ? null : Number(e.ultima_carga),
        exercicio: comUrl(e.exercicio)!,
        alternativo: comUrl(e.alternativo),
      })),
    })),
    aerobicos: (p.aerobicos ?? []).map((a) => ({ ...a, dias_semana: a.dias_semana ?? [], blocos: a.blocos ?? [] })),
  };
}
