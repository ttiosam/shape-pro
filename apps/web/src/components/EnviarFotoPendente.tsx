"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { enviarAvatar, lerAvatarPendente, limparAvatarPendente } from "@/lib/avatar-navegador";

/**
 * A foto escolhida no cadastro fica guardada no aparelho até a pessoa
 * confirmar o e-mail e entrar; aqui ela é enviada na primeira visita.
 */
export function EnviarFotoPendente({ usuarioId, temFoto }: { usuarioId: string; temFoto: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const pendente = lerAvatarPendente();
    if (!pendente) return;
    if (temFoto) {
      limparAvatarPendente();
      return;
    }
    (async () => {
      try {
        const foto = await (await fetch(pendente)).blob();
        await enviarAvatar(supabaseNavegador(), usuarioId, foto);
        limparAvatarPendente();
        router.refresh();
      } catch {
        /* tenta de novo na próxima visita */
      }
    })();
  }, [usuarioId, temFoto, router]);
  return null;
}
