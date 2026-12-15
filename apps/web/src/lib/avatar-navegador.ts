"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BUCKET_AVATARES,
  CHAVE_AVATAR_PENDENTE,
  TAMANHO_AVATAR,
  caminhoAvatar,
  recorteQuadrado,
} from "./avatar";

/** Recorta no centro, reduz para 400×400 e devolve JPEG. */
export async function prepararFoto(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  const imagem = await createImageBitmap(arquivo);
  const { x, y, lado } = recorteQuadrado(imagem.width, imagem.height);
  const canvas = document.createElement("canvas");
  canvas.width = TAMANHO_AVATAR;
  canvas.height = TAMANHO_AVATAR;
  canvas.getContext("2d")!.drawImage(imagem, x, y, lado, lado, 0, 0, TAMANHO_AVATAR, TAMANHO_AVATAR);
  imagem.close();
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Não foi possível ler a foto."))), "image/jpeg", 0.85),
  );
}

export function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result));
    leitor.onerror = () => falha(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

/** Envia a foto, grava o caminho no perfil e apaga a anterior. */
export async function enviarAvatar(
  supabase: SupabaseClient,
  usuarioId: string,
  foto: Blob,
  anterior?: string | null,
): Promise<string> {
  const path = caminhoAvatar(usuarioId);
  const { error } = await supabase.storage
    .from(BUCKET_AVATARES)
    .upload(path, foto, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(error.message);
  const { error: e2 } = await supabase
    .schema("core")
    .from("usuario")
    .update({ avatar_path: path })
    .eq("id", usuarioId);
  if (e2) throw new Error(e2.message);
  if (anterior && anterior !== path) await supabase.storage.from(BUCKET_AVATARES).remove([anterior]);
  return path;
}

/** Foto escolhida no cadastro antes da confirmação do e-mail (ainda sem sessão). */
export function guardarAvatarPendente(dataUrl: string) {
  try {
    localStorage.setItem(CHAVE_AVATAR_PENDENTE, dataUrl);
  } catch {
    /* sem espaço ou modo privado: a pessoa adiciona a foto depois no perfil */
  }
}

export function lerAvatarPendente(): string | null {
  try {
    return localStorage.getItem(CHAVE_AVATAR_PENDENTE);
  } catch {
    return null;
  }
}

export function limparAvatarPendente() {
  try {
    localStorage.removeItem(CHAVE_AVATAR_PENDENTE);
  } catch {
    /* nada */
  }
}
