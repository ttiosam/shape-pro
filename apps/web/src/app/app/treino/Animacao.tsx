"use client";

import { useEffect, useRef } from "react";
import { ehVideo, nomeMusculo } from "@/lib/animacoes";

/**
 * Animação demonstrativa em loop, sem som e sem controles: o aluno olha e entende
 * o movimento. Sem animação, usa a mídia própria do exercício; sem nenhuma, mostra
 * um aviso discreto.
 */
export function Animacao({
  url,
  capa,
  midia,
  nome,
  pausada = false,
}: {
  url: string | null | undefined;
  capa?: string | null;
  midia?: string | null;
  nome: string;
  pausada?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const fonte = url ?? midia ?? null;

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (pausada) v.pause();
    else void v.play().catch(() => {});
  }, [pausada, fonte]);

  if (!fonte) {
    return (
      <div className="palco-animacao vazio" role="img" aria-label={`Animação de ${nome} ainda não disponível`}>
        <span className="suave">Animação em breve</span>
      </div>
    );
  }
  return (
    <div className="palco-animacao">
      {ehVideo(fonte) ? (
        <video
          ref={video}
          key={fonte}
          src={fonte}
          poster={capa ?? undefined}
          muted
          loop
          playsInline
          autoPlay={!pausada}
          preload="metadata"
          aria-label={`Demonstração: ${nome}`}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pausada && capa ? capa : fonte} alt={`Demonstração: ${nome}`} />
      )}
    </div>
  );
}

/** Músculos trabalhados: principais em destaque, secundários em seguida. */
export function Musculos({ principais = [], secundarios = [] }: { principais?: string[]; secundarios?: string[] }) {
  if (principais.length + secundarios.length === 0) return null;
  return (
    <ul className="musculos" aria-label="Músculos trabalhados">
      {principais.map((m) => (
        <li key={m} className="principal">
          {nomeMusculo(m)}
        </li>
      ))}
      {secundarios.map((m) => (
        <li key={m}>{nomeMusculo(m)}</li>
      ))}
    </ul>
  );
}
