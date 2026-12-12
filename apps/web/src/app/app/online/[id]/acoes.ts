"use server";

import { saude } from "@/lib/dados";

export async function responderOnline(
  id: string,
  respostas: Record<string, number | string>,
  fotos: { vista: string; path: string }[],
): Promise<{ erro?: string }> {
  const { error } = await (await saude()).rpc("responder_avaliacao_online", { p_id: id, p_respostas: respostas, p_fotos: fotos });
  return error ? { erro: error.message } : {};
}
