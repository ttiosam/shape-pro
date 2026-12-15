import { iniciais, urlAvatar } from "@/lib/avatar";

/** Foto de perfil redonda; sem foto, mostra as iniciais. */
export function Avatar({
  nome,
  path,
  tamanho = 48,
  src,
}: {
  nome: string;
  path?: string | null;
  tamanho?: number;
  /** Prévia local (data URL) antes do envio. */
  src?: string | null;
}) {
  const url = src ?? urlAvatar(path);
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.38) };
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="avatar" src={url} alt={`Foto de ${nome}`} style={estilo} />
  ) : (
    <span className="avatar avatar-iniciais" role="img" aria-label={nome} style={estilo}>
      {iniciais(nome)}
    </span>
  );
}
