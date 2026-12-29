"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { Animacao } from "./Animacao";

/** Elemento <model-viewer> (Google), carregado só no navegador. */
type ElementoModelo = HTMLElement & { play: () => void; pause: () => void; loaded: boolean };

let carregando: Promise<unknown> | null = null;
function carregarModelViewer() {
  if (!carregando) {
    // Decodificador da compressão meshopt servido pelo próprio app (sem CDN);
    // o model-viewer lê esta configuração global ao iniciar.
    const w = self as unknown as { ModelViewerElement?: Record<string, string> };
    w.ModelViewerElement = { ...w.ModelViewerElement, meshoptDecoderLocation: "/vendor/meshopt_decoder.js" };
    carregando = import("@google/model-viewer");
  }
  return carregando;
}

/**
 * Animação 3D que o aluno gira com o dedo (ou o mouse). Enquanto o modelo
 * carrega, e se o aparelho não der conta, mostra o vídeo em loop.
 */
export function Modelo3D({
  url,
  video,
  capa,
  nome,
  pausada = false,
}: {
  url: string;
  video?: string | null;
  capa?: string | null;
  nome: string;
  pausada?: boolean;
}) {
  const ref = useRef<ElementoModelo | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    carregarModelViewer().catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ok = () => setPronto(true);
    const erro = () => setFalhou(true);
    el.addEventListener("load", ok);
    el.addEventListener("error", erro);
    return () => {
      el.removeEventListener("load", ok);
      el.removeEventListener("error", erro);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !pronto) return;
    if (pausada) el.pause();
    else el.play();
  }, [pausada, pronto]);

  if (falhou) return <Animacao url={video} capa={capa} nome={nome} pausada={pausada} />;

  return (
    <div className="palco-animacao palco-3d">
      {!pronto && (
        <div className="palco-3d-espera">
          <Animacao url={video} capa={capa} nome={nome} pausada={pausada} />
        </div>
      )}
      {createElement("model-viewer", {
        ref,
        src: url,
        alt: `Demonstração em 3D: ${nome}`,
        "camera-controls": "",
        "touch-action": "pan-y",
        autoplay: "",
        "interaction-prompt": "none",
        "camera-orbit": "-35deg 60deg 78%",
        "min-camera-orbit": "auto 5deg auto",
        "max-camera-orbit": "auto 95deg auto",
        "shadow-intensity": "1",
        "shadow-softness": "0.8",
        exposure: "0.8",
        "environment-image": "neutral",
        loading: "eager",
        style: { width: "100%", height: "100%", background: "transparent", opacity: pronto ? 1 : 0 },
      })}
      <span className="palco-3d-dica" aria-hidden="true">
        ⟲ Arraste para girar
      </span>
    </div>
  );
}
