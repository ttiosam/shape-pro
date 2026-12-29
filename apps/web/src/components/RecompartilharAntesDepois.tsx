"use client";

import { useEffect, useRef, useState } from "react";
import { paraStories } from "@/lib/antes-depois-navegador";

type Destino = "stories" | "baixar";

/** iPad recente se apresenta como Mac, mas tem tela de toque. */
const ehIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

/** Menu de três pontinhos do post: leva para fora do app a imagem que a própria pessoa publicou. */
export function RecompartilharAntesDepois({ post, children }: { post: string; children?: React.ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const [aberto, setAberto] = useState(false);
  const prontos = useRef<Partial<Record<Destino, File>>>({});
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAberto(false);
      menu.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  async function preparar(destino: Destino) {
    const guardado = prontos.current[destino];
    if (guardado) return guardado;
    const r = await fetch(`/app/comunidade/foto/${post}`);
    if (!r.ok || !r.headers.get("Content-Type")?.startsWith("image/")) throw new Error("imagem");
    const publicada = await r.blob();
    const blob = destino === "stories" ? await paraStories(publicada) : publicada;
    const nome = `meu-shape-antes-e-depois${destino === "stories" ? "-stories" : ""}.jpg`;
    return (prontos.current[destino] = new File([blob], nome, { type: "image/jpeg" }));
  }

  async function levar(destino: Destino) {
    setOcupado(true);
    setAberto(false);
    setAviso("Preparando a imagem…");
    try {
      const arquivo = await preparar(destino);
      // No iPhone, download vai para Arquivos; só o menu do sistema salva em Fotos.
      const peloMenu = destino === "stories" || ehIphone();
      if (peloMenu && navigator.canShare?.({ files: [arquivo] })) {
        setAviso(destino === "stories" ? "No menu, escolha Instagram e depois Stories." : "No menu, escolha Salvar imagem.");
        await navigator.share({ files: [arquivo] });
        setAviso(null);
        return;
      }
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = arquivo.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setAviso(destino === "stories" ? "Imagem baixada no tamanho dos Stories. Agora é só postar no Instagram." : "Imagem baixada.");
    } catch (e) {
      const nome = (e as Error).name;
      // Internet lenta: o celular exige um toque recente para abrir o menu. A imagem já ficou pronta.
      if (nome === "NotAllowedError") {
        setAviso("Imagem pronta. Toque de novo para continuar.");
        setAberto(true);
      } else setAviso(nome === "AbortError" ? null : "Não foi possível abrir a imagem. Confira a internet e tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <div className="post-menu" ref={menu}>
        <button type="button" className="pilula" aria-label="Mais opções do post" aria-expanded={aberto} disabled={ocupado} onClick={() => setAberto(!aberto)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
        {aberto && (
          <div className="post-menu-lista">
            <button type="button" onClick={() => levar("stories")}>Postar nos Stories</button>
            <button type="button" onClick={() => levar("baixar")}>Baixar imagem</button>
            {children}
          </div>
        )}
      </div>
      <p className="suave pequeno recompartilhar-aviso" role="status">{aviso}</p>
    </>
  );
}
