"use server";

import { revalidatePath } from "next/cache";
import { treinoCatalogo, usuarioAtual } from "@/lib/dados";

export async function criarExercicio(d: {
  nome: string;
  grupo: string;
  equipamento: string;
  instrucoes: string;
  midia_path: string | null;
  compartilhado: boolean;
}): Promise<{ erro?: string }> {
  const u = await usuarioAtual();
  const { error } = await (await treinoCatalogo())
    .from("exercicio")
    .insert({ ...d, nome: d.nome.trim(), equipamento: d.equipamento.trim() || "livre", criado_por: u.id });
  revalidatePath("/pro/exercicios");
  return error ? { erro: error.message } : {};
}

export async function alterarExercicio(id: string, d: { instrucoes?: string; midia_path?: string | null; ativo?: boolean }): Promise<{ erro?: string }> {
  const { error } = await (await treinoCatalogo()).from("exercicio").update(d).eq("id", id);
  revalidatePath("/pro/exercicios");
  return error ? { erro: error.message } : {};
}
