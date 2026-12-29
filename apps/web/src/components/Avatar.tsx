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
  if (!url && (!nome.trim() || nome === "?")) {
    return (
      <span className="avatar avatar-vazio" role="img" aria-label="Sem foto" style={estilo}>
        <svg width="45%" height="45%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </svg>
      </span>
    );
  }
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="avatar" src={url} alt={`Foto de ${nome}`} style={estilo} />
  ) : (
    <span className="avatar avatar-iniciais" role="img" aria-label={nome} style={estilo}>
      {iniciais(nome)}
    </span>
  );
}

/** Selo da moderação: coroa amarela em fundo azul, no lugar da foto de perfil. */
export function Coroa({ tamanho = 44 }: { tamanho?: number }) {
  return (
    <span className="avatar avatar-coroa" aria-hidden="true" style={{ width: tamanho, height: tamanho }}>
      <svg width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M4 16 2.8 7.2l5 3.8L12 4.2l4.2 6.8 5-3.8L20 16z" />
        <path d="M4.6 19.4h14.8" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </span>
  );
}
