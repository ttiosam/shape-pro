"use client";

import { useState, useTransition } from "react";
import { linkNovaSenha, linkWhatsApp } from "@/lib/acesso";
import { gerarLinkSenha } from "../../acoes";

/** Gera o link com que a própria pessoa cria outra senha. */
export function LinkSenha({ usuario, nome, telefone }: { usuario: string; nome: string; telefone: string | null }) {
  const [link, setLink] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendente, iniciar] = useTransition();
  const texto = `Oi, ${nome.trim().split(/\s+/)[0]}! Use este link para criar uma nova senha no Meu Shape. Ele vale por pouco tempo e só funciona uma vez: ${link}`;

  function gerar() {
    setErro(null);
    setCopiado(false);
    iniciar(async () => {
      const r = await gerarLinkSenha(usuario);
      if ("erro" in r) {
        setLink(null);
        setErro(r.erro);
      } else setLink(linkNovaSenha(window.location.origin, r.codigo));
    });
  }

  return (
    <>
      <div className="acoes-form">
        <button type="button" className={link ? "secundario" : ""} disabled={pendente} onClick={gerar}>
          {pendente ? "Gerando..." : link ? "Gerar outro link" : "Gerar link de nova senha"}
        </button>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {link && (
        <div className="estado-atual">
          <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 200 }} aria-label="Link de nova senha" />
          <button
            type="button"
            className="secundario"
            onClick={() => navigator.clipboard?.writeText(link).then(() => setCopiado(true)).catch(() => setCopiado(false))}
          >
            {copiado ? "Copiado" : "Copiar"}
          </button>
          <a className="botao" href={linkWhatsApp(telefone, texto)} target="_blank" rel="noopener noreferrer">
            Enviar pelo WhatsApp
          </a>
          <span className="suave pequeno">
            Mande só para a própria pessoa: quem abrir o link entra na conta dela. Ele vale por pouco tempo, uma única vez.
          </span>
        </div>
      )}
    </>
  );
}
