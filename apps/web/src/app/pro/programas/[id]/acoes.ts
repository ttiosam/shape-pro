"use server";

import { revalidatePath } from "next/cache";
import { saude } from "@/lib/dados";
import type { EstruturaPrograma } from "@/lib/treino";

type R = { erro?: string; id?: string };

export async function salvarPrograma(id: string, estrutura: EstruturaPrograma): Promise<R> {
  const { error } = await (await saude()).rpc("salvar_programa", { p_programa: id, p_estrutura: estrutura });
  revalidatePath(`/pro/programas/${id}`);
  return error ? { erro: error.message } : {};
}

export async function publicarPrograma(id: string, estrutura: EstruturaPrograma): Promise<R> {
  const db = await saude();
  const s = await db.rpc("salvar_programa", { p_programa: id, p_estrutura: estrutura });
  if (s.error) return { erro: s.error.message };
  const { error } = await db.rpc("publicar_programa", { p_programa: id });
  revalidatePath(`/pro/programas/${id}`);
  return error ? { erro: error.message } : {};
}

export async function copiarPrograma(id: string, aluno: string | null): Promise<R> {
  const { data, error } = await (await saude()).rpc("copiar_programa", { p_programa: id, p_aluno: aluno });
  return error ? { erro: error.message } : { id: data as string };
}

export async function salvarComoModelo(id: string, nome: string, compartilhado: boolean): Promise<R> {
  const { data, error } = await (await saude()).rpc("salvar_como_modelo", { p_programa: id, p_nome: nome, p_compartilhado: compartilhado });
  return error ? { erro: error.message } : { id: data as string };
}

export async function arquivarPrograma(id: string): Promise<R> {
  const { error } = await (await saude()).rpc("arquivar_programa", { p_programa: id });
  return error ? { erro: error.message } : {};
}
