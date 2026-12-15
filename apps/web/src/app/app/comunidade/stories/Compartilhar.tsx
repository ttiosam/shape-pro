"use client";

import { useState } from "react";

/** Compartilha o PNG (Stories, WhatsApp...) pelo menu do celular; no computador, baixa. */
export function CompartilharCard({ src, nome }: { src: string; nome: string }) {
  const [estado, setEstado] = useState<string | null>(null);

  async function compartilhar() {
    setEstado("Preparando…");
    try {
      const blob = await (await fetch(src)).blob();
      const arquivo = new File([blob], nome, { type: "image/png" });
      if (navigator.canShare?.({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], title: "Minha conquista no Meu Shape" });
        setEstado(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      a.click();
      URL.revokeObjectURL(url);
      setEstado("Imagem baixada. Poste nos seus Stories!");
    } catch (e) {
      setEstado((e as Error).name === "AbortError" ? null : "Não foi possível compartilhar. Tente baixar a imagem.");
    }
  }

  return (
    <div className="pilha">
      <button type="button" onClick={compartilhar}>Compartilhar nos Stories</button>
      <a className="botao secundario" href={src} download={nome}>Baixar imagem</a>
      {estado && <p className="suave" role="status">{estado}</p>}
    </div>
  );
}
