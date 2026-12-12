"use server";

import { revalidatePath } from "next/cache";
import { saude } from "@/lib/dados";

type R = { erro?: string };

const resposta = (error: { message: string } | null): R => (error ? { erro: error.message } : {});

export async function iniciarExecucao(id: string, treino: string, iniciadaEm: string): Promise<R> {
  const { error } = await (await saude()).rpc("iniciar_execucao", { p_id: id, p_treino: treino, p_iniciada_em: iniciadaEm });
  return resposta(error);
}

export async function registrarSerie(
  execucao: string,
  treinoExercicio: string,
  serie: number,
  repeticoes: number | null,
  carga: number | null,
  trocou: boolean,
): Promise<R> {
  const { error } = await (await saude()).rpc("registrar_serie", {
    p_execucao: execucao,
    p_treino_exercicio: treinoExercicio,
    p_serie: serie,
    p_repeticoes: repeticoes,
    p_carga: carga,
    p_trocou: trocou,
  });
  return resposta(error);
}

export async function desfazerSerie(execucao: string, treinoExercicio: string, serie: number): Promise<R> {
  const { error } = await (await saude()).rpc("desfazer_serie", {
    p_execucao: execucao,
    p_treino_exercicio: treinoExercicio,
    p_serie: serie,
  });
  return resposta(error);
}

export async function concluirExecucao(execucao: string, concluidaEm: string): Promise<R> {
  const { error } = await (await saude()).rpc("concluir_execucao", { p_execucao: execucao, p_concluida_em: concluidaEm });
  if (!error) revalidatePath("/app/treino");
  return resposta(error);
}

export async function registrarFeedback(
  execucao: string,
  borg: number,
  dorLocal: string | null,
  dorIntensidade: number | null,
  naoFez: string[],
  comentario: string | null,
): Promise<R> {
  const { error } = await (await saude()).rpc("registrar_feedback", {
    p_execucao: execucao,
    p_borg: borg,
    p_dor_local: dorLocal,
    p_dor_intensidade: dorIntensidade,
    p_nao_fez: naoFez,
    p_comentario: comentario,
  });
  return resposta(error);
}
