"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { enviarMensagem, lerMensagens, type Mensagem } from "@/lib/chat-acoes";

const hora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Chat simples. Busca mensagens novas a cada poucos segundos com a aba aberta. */
export function Chat({
  conversa,
  liberado,
  iniciais,
  avisoBloqueio,
}: {
  conversa: string;
  liberado: boolean;
  iniciais: Mensagem[];
  avisoBloqueio: string;
}) {
  const [mensagens, setMensagens] = useState<Mensagem[]>(iniciais);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  const atualizar = useCallback(async () => {
    const ultima = mensagens.at(-1)?.criada_em ?? null;
    try {
      const r = await lerMensagens(conversa, ultima);
      if (r.mensagens?.length) setMensagens((m) => [...m, ...r.mensagens!.filter((x) => !m.some((y) => y.id === x.id))]);
    } catch {
      // sem conexão: tenta de novo no próximo ciclo
    }
  }, [conversa, mensagens]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void atualizar();
    }, 6000);
    return () => clearInterval(t);
  }, [atualizar]);

  useEffect(() => {
    fim.current?.scrollIntoView?.({ block: "end" });
  }, [mensagens.length]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true);
    setErro(null);
    try {
      const r = await enviarMensagem(conversa, texto);
      if (r.erro) setErro(r.erro);
      else {
        setTexto("");
        await atualizar();
      }
    } catch {
      setErro("Sem conexão. A mensagem não foi enviada.");
    }
    setEnviando(false);
  };

  return (
    <>
      <div className="chat" aria-live="polite">
        {mensagens.length === 0 && <p className="suave">Nenhuma mensagem ainda.</p>}
        {mensagens.map((m) => (
          <div key={m.id} className={m.minha ? "msg minha" : "msg"}>
            {m.texto}
            <time dateTime={m.criada_em}>
              {hora(m.criada_em)}
              {m.minha && m.lida_em ? " · lida" : ""}
            </time>
          </div>
        ))}
        <div ref={fim} />
      </div>
      {liberado ? (
        <form onSubmit={(e) => void enviar(e)} className="linha">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={2000}
            rows={2}
            aria-label="Mensagem"
            style={{ flex: 1, minWidth: 220 }}
          />
          <button disabled={enviando || !texto.trim()}>Enviar</button>
        </form>
      ) : (
        <p className="aviso">{avisoBloqueio}</p>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </>
  );
}
