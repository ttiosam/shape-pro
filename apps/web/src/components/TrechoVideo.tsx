"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Trecho do vídeo no banner: sem som, em loop e só enquanto está na tela.
 * Fica parado na capa com economia de dados ou "reduzir movimento" ligados.
 */
export default function TrechoVideo({ src, capa }: { src: string; capa: string | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [parado, setParado] = useState<boolean | null>(null);

  useEffect(() => {
    const economia = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ?? false;
    setParado(economia || window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!v || parado === null) return;
    if (parado) {
      v.pause();
      return;
    }
    // O React não escreve o atributo muted no HTML, e sem ele o celular bloqueia o início automático.
    v.muted = true;
    const visivel = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) v.play().catch(() => undefined);
      else v.pause();
    });
    visivel.observe(v);
    return () => visivel.disconnect();
  }, [parado]);

  return (
    <>
      <video ref={ref} src={capa ? src : `${src}#t=0.1`} poster={capa ?? undefined} muted loop playsInline preload={capa ? "none" : "metadata"} aria-hidden="true" tabIndex={-1} />
      {parado !== null && (
        <button
          type="button"
          className="trecho-controle"
          aria-label={parado ? "Tocar o vídeo do banner" : "Pausar o vídeo do banner"}
          onClick={() => setParado(!parado)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
            {parado ? <path d="M4 2l10 6-10 6z" /> : <path d="M3 2h4v12H3zM9 2h4v12H9z" />}
          </svg>
        </button>
      )}
    </>
  );
}
