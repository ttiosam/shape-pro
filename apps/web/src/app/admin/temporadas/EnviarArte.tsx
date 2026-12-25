"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { ARTES, BUCKET_TEMPORADAS, LIMITE_VIDEO, proporcaoCerta, recorteCentral, urlTemporada, type TipoArte } from "@/lib/temporadas";
import { definirArquivo } from "./acoes";

/** Ajusta a imagem para a medida da arte (recorte central se a proporção for outra). */
async function ajustar(tipo: TipoArte, arquivo: File): Promise<{ blob: Blob; aviso: string | null }> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Escolha uma imagem JPG ou PNG.");
  const arte = ARTES[tipo];
  const img = await createImageBitmap(arquivo);
  const r = recorteCentral(tipo, img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = arte.largura;
  canvas.height = arte.altura;
  canvas.getContext("2d")!.drawImage(img, r.x, r.y, r.largura, r.altura, 0, 0, arte.largura, arte.altura);
  const medida = `${img.width} × ${img.height}`;
  const aviso = !proporcaoCerta(tipo, img.width, img.height)
    ? `Sua imagem tem ${medida}. As sobras das bordas foram cortadas para caber em ${arte.largura} × ${arte.altura}.`
    : img.width < arte.largura
      ? `Sua imagem tem ${medida}, menor que o ideal. Ela pode ficar sem nitidez.`
      : null;
  img.close();
  // Só o selo precisa de transparência.
  const formato = tipo === "selo" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob>((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Não foi possível ler a imagem."))), formato, 0.88),
  );
  return { blob, aviso };
}

async function enviar(pasta: string, blob: Blob, ext: string): Promise<string> {
  const path = `${pasta}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseNavegador()
    .storage.from(BUCKET_TEMPORADAS)
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return path;
}

/** Uma arte da temporada (ou o vídeo): medida em pixels, prévia e envio. */
export function EnviarArte({ tipo, id, pasta, atual }: { tipo: TipoArte | "video"; id: string; pasta: string; atual: string | null }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"parado" | "enviando">("parado");
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const video = tipo === "video";
  const arte = video
    ? { nome: "Vídeo de lançamento", largura: 1080, altura: 1920, dica: "MP4 vertical de até 50 MB. Horizontal também funciona." }
    : ARTES[tipo];
  const campo = `arte-${tipo}-${id}`;
  const url = urlTemporada(atual);

  async function trocar(novo: () => Promise<string | null>) {
    setEstado("enviando");
    setErro(null);
    try {
      const path = await novo();
      const falha = await definirArquivo(tipo, id, path);
      if (falha) throw new Error(falha);
      if (atual) await supabaseNavegador().storage.from(BUCKET_TEMPORADAS).remove([atual]);
      router.refresh();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEstado("parado");
    }
  }

  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setAviso(null);
    void trocar(async () => {
      if (tipo === "video") {
        if (!["video/mp4", "video/webm"].includes(arquivo.type)) throw new Error("Envie o vídeo em MP4.");
        if (arquivo.size > LIMITE_VIDEO)
          throw new Error(`O vídeo tem ${Math.round(arquivo.size / 1024 / 1024)} MB e o limite é 50 MB. Exporte menor ou use o link do YouTube.`);
        return enviar(pasta, arquivo, arquivo.type === "video/webm" ? "webm" : "mp4");
      }
      const { blob, aviso: a } = await ajustar(tipo, arquivo);
      setAviso(a);
      return enviar(pasta, blob, tipo === "selo" ? "png" : "jpg");
    });
  }

  return (
    <div className="arte">
      <strong>{arte.nome}</strong>
      <span className="medida">
        {arte.largura} × {arte.altura} px
      </span>
      <div className="quadro">
        {url ? (
          video ? (
            <video src={url} controls playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={`${arte.nome} atual`} />
          )
        ) : (
          <span className="molde" style={{ aspectRatio: `${arte.largura} / ${arte.altura}`, height: arte.altura >= arte.largura ? 160 : 130 }}>
            sem arquivo
          </span>
        )}
      </div>
      <span className="suave pequeno">{arte.dica}</span>
      <div className="acoes-form">
        <label htmlFor={campo} className="botao secundario" aria-disabled={estado === "enviando"}>
          {estado === "enviando" ? "Enviando…" : url ? "Trocar" : "Enviar"}
        </label>
        <input id={campo} type="file" className="sr" accept={video ? "video/mp4,video/webm" : "image/png,image/jpeg,image/webp"} disabled={estado === "enviando"} onChange={escolher} />
        {url && estado === "parado" && (
          <button type="button" className="secundario" onClick={() => void trocar(async () => null)}>
            Tirar
          </button>
        )}
      </div>
      {aviso && <p className="aviso pequeno" role="status" style={{ margin: 0 }}>{aviso}</p>}
      {erro && <p className="erro pequeno" role="alert" style={{ margin: 0 }}>{erro}</p>}
    </div>
  );
}
