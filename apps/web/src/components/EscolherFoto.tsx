"use client";

import { useId, useState } from "react";
import { Avatar } from "./Avatar";
import { blobParaDataUrl, prepararFoto } from "@/lib/avatar-navegador";

/** Escolha da foto de perfil: câmera ou galeria, com prévia redonda. */
export function EscolherFoto({
  nome,
  atual,
  onFoto,
  titulo = "Adicione sua foto",
}: {
  nome: string;
  atual?: string | null;
  onFoto: (foto: Blob | null, previa: string | null) => void;
  titulo?: string;
}) {
  const id = useId();
  const [previa, setPrevia] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setErro(null);
    try {
      const foto = await prepararFoto(arquivo);
      const url = await blobParaDataUrl(foto);
      setPrevia(url);
      onFoto(foto, url);
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  function remover() {
    setPrevia(null);
    onFoto(null, null);
  }

  return (
    <div className="escolher-foto">
      <div className={`escolher-foto-circulo${previa || atual ? "" : " vazio"}`}>
        <Avatar nome={nome || "?"} path={atual} src={previa} tamanho={120} />
      </div>
      <strong>{titulo}</strong>
      <span className="suave">
        Opcional. Ela aparece no seu perfil e nos seus posts da comunidade.
      </span>
      <div className="linha">
        <label htmlFor={`${id}-camera`} className="botao secundario">
          Tirar foto
        </label>
        <input id={`${id}-camera`} type="file" accept="image/*" capture="user" hidden onChange={escolher} />
        <label htmlFor={`${id}-galeria`} className="botao secundario">
          Escolher da galeria
        </label>
        <input id={`${id}-galeria`} type="file" accept="image/*" hidden onChange={escolher} />
        {previa && (
          <button type="button" className="secundario" onClick={remover}>
            Remover
          </button>
        )}
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  );
}
