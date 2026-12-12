"use server";

import { engajamento } from "@/lib/dados";

export interface Mensagem {
  id: string;
  texto: string;
  criada_em: string;
  lida_em: string | null;
  minha: boolean;
}

export async function lerMensagens(conversa: string, depois: string | null): Promise<{ mensagens?: Mensagem[]; erro?: string }> {
  const { data, error } = await (await engajamento()).rpc("ler_mensagens", { p_conversa: conversa, p_depois: depois });
  if (error) return { erro: error.message };
  return { mensagens: (data ?? []) as Mensagem[] };
}

export async function enviarMensagem(conversa: string, texto: string): Promise<{ erro?: string }> {
  const t = texto.trim();
  if (!t) return {};
  const { error } = await (await engajamento()).rpc("enviar_mensagem", { p_conversa: conversa, p_texto: t.slice(0, 2000) });
  return error ? { erro: error.message } : {};
}
