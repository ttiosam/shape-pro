/** Foto de perfil: recorte, URL pública e iniciais. Sem dependências de servidor. */

export const BUCKET_AVATARES = "avatares";
export const TAMANHO_AVATAR = 400;
export const CHAVE_AVATAR_PENDENTE = "shape:avatar-pendente";

/** Recorte quadrado central de uma imagem `largura` × `altura`. */
export function recorteQuadrado(largura: number, altura: number) {
  const lado = Math.min(largura, altura);
  return { x: Math.round((largura - lado) / 2), y: Math.round((altura - lado) / 2), lado };
}

/** Caminho novo a cada troca, para não ficar foto antiga em cache. */
export function caminhoAvatar(usuarioId: string, agora = Date.now()): string {
  return `${usuarioId}/${agora}.jpg`;
}

export function urlAvatar(path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!path || !base) return null;
  return `${base}/storage/v1/object/public/${BUCKET_AVATARES}/${path}`;
}

/** "Mariana Costa Lima" → "ML"; "Ana" → "A". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0]![0]!;
  const ultima = partes.length > 1 ? partes[partes.length - 1]![0]! : "";
  return (primeira + ultima).toUpperCase();
}
