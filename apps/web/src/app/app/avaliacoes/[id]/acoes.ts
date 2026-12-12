"use server";

import { revalidatePath } from "next/cache";
import { saude } from "@/lib/dados";

export async function criarLink(avaliacaoId: string, horas: number): Promise<{ erro?: string; token?: string }> {
  const { data, error } = await (await saude()).rpc("criar_compartilhamento", { p_avaliacao: avaliacaoId, p_horas: horas });
  revalidatePath(`/app/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : { token: data as string };
}

export async function revogarLink(avaliacaoId: string, linkId: string): Promise<{ erro?: string }> {
  const { error } = await (await saude()).rpc("revogar_compartilhamento", { p_id: linkId });
  revalidatePath(`/app/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}
