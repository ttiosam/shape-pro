"use client";

import { useRef, useState } from "react";
import { paraStories } from "@/lib/antes-depois-navegador";

type Destino = "stories" | "baixar";

/** iPad recente se apresenta como Mac, mas tem tela de toque. */
const ehIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);

/** Leva para fora do app a imagem que a própria pessoa já publicou na comunidade. */
export function RecompartilharAntesDepois({ post }: { post: string }) {
  const prontos = useRef<Partial<Record<Destino, File>>>({});
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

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
      if (nome === "NotAllowedError") setAviso("Imagem pronta. Toque de novo para continuar.");
      else setAviso(nome === "AbortError" ? null : "Não foi possível abrir a imagem. Confira a internet e tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <button type="button" className="pilula ativa" disabled={ocupado} onClick={() => levar("stories")}>
        Postar nos Stories
      </button>
      <button type="button" className="pilula" disabled={ocupado} onClick={() => levar("baixar")}>
        Baixar imagem
      </button>
      <p className="suave pequeno recompartilhar-aviso" role="status">{aviso}</p>
    </>
  );
}
