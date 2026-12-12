"use client";

import { supabaseNavegador } from "@/lib/supabase/browser";
import { registrarFoto } from "./acoes";

/**
 * Envia a foto para o Storage (pasta privada do aluno) e registra na avaliação.
 * Roda no navegador; sem conexão, lança erro de rede para a fila guardar.
 */
export async function enviarFoto(avaliacaoId: string, alunoId: string, vista: string, arquivo: Blob, ext: string) {
  const caminho = `${alunoId}/fotos/${crypto.randomUUID()}.${ext}`;
  const up = await supabaseNavegador().storage.from("saude").upload(caminho, arquivo, { upsert: false, contentType: arquivo.type || undefined });
  if (up.error) {
    if (/fetch|network|load failed/i.test(up.error.message)) throw new TypeError(up.error.message);
    return { erro: `Falha ao enviar a foto: ${up.error.message}` };
  }
  return registrarFoto(avaliacaoId, vista, caminho);
}
