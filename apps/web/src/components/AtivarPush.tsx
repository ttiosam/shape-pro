"use client";

import { useEffect, useState } from "react";
import { chaveVapid } from "@/lib/acompanhamento";
import { removerInscricao, salvarInscricao } from "@/app/app/notificacoes/acoes";

type Estado = "carregando" | "sem-suporte" | "instalar" | "sem-chave" | "negado" | "desligado" | "ligado";

/** Liga ou desliga as notificações push neste aparelho. */
export function AtivarPush({ chavePublica }: { chavePublica: string }) {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalado = window.matchMedia?.("(display-mode: standalone)").matches;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return setEstado(ios && !instalado ? "instalar" : "sem-suporte");
      }
      if (!chavePublica) return setEstado("sem-chave");
      if (Notification.permission === "denied") return setEstado("negado");
      const reg = await navigator.serviceWorker.ready;
      setEstado((await reg.pushManager.getSubscription()) ? "ligado" : "desligado");
    })();
  }, [chavePublica]);

  const ligar = async () => {
    setErro(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setEstado("negado");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveVapid(chavePublica) as BufferSource });
      const j = sub.toJSON();
      const r = await salvarInscricao(sub.endpoint, j.keys?.p256dh ?? "", j.keys?.auth ?? "");
      if (r.erro) setErro(r.erro);
      else setEstado("ligado");
    } catch {
      setErro("Não foi possível ligar as notificações neste aparelho.");
    }
  };

  const desligar = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await removerInscricao(sub.endpoint);
      await sub.unsubscribe();
    }
    setEstado("desligado");
  };

  return (
    <section className="cartao" style={{ marginBottom: 16 }}>
      <h2 style={{ marginTop: 0 }}>Notificações neste aparelho</h2>
      {estado === "carregando" && <p className="suave">Verificando…</p>}
      {estado === "sem-suporte" && <p className="suave">Este navegador não recebe notificações push. Os avisos continuam aqui no app.</p>}
      {estado === "instalar" && (
        <p>
          No iPhone, as notificações só funcionam com o app instalado: toque em Compartilhar e depois em <strong>Adicionar à Tela de Início</strong>,
          abra o SHAPE PRO pelo ícone e volte aqui.
        </p>
      )}
      {estado === "sem-chave" && <p className="suave">As notificações push ainda não foram configuradas pela SHAPE.</p>}
      {estado === "negado" && <p className="aviso">As notificações estão bloqueadas nas configurações do navegador para este site.</p>}
      {estado === "desligado" && (
        <button type="button" onClick={() => void ligar()}>
          Ligar notificações
        </button>
      )}
      {estado === "ligado" && (
        <p>
          Ligadas.{" "}
          <button type="button" className="secundario" onClick={() => void desligar()}>
            Desligar
          </button>
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
    </section>
  );
}
