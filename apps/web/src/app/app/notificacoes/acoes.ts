"use server";

import { revalidatePath } from "next/cache";
import { engajamento } from "@/lib/dados";

export async function salvarInscricao(endpoint: string, p256dh: string, auth: string): Promise<{ erro?: string }> {
  if (!endpoint.startsWith("https://")) return { erro: "Inscrição inválida." };
  const { error } = await (await engajamento()).rpc("salvar_inscricao_push", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
  return error ? { erro: error.message } : {};
}

export async function removerInscricao(endpoint: string): Promise<void> {
  await (await engajamento()).from("inscricao_push").delete().eq("endpoint", endpoint);
}

export async function marcarLidas(): Promise<void> {
  await (await engajamento()).rpc("marcar_notificacoes_lidas", {});
  revalidatePath("/app/notificacoes");
}
