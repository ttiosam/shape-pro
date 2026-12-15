"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EscolherFoto } from "@/components/EscolherFoto";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { enviarAvatar } from "@/lib/avatar-navegador";

export function TrocarFoto({
  usuarioId,
  nome,
  atual,
}: {
  usuarioId: string;
  nome: string;
  atual: string | null;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<"parado" | "enviando" | "ok" | "erro">("parado");
  const [erro, setErro] = useState<string | null>(null);

  async function aoEscolher(foto: Blob | null) {
    if (!foto) return;
    setEstado("enviando");
    setErro(null);
    try {
      await enviarAvatar(supabaseNavegador(), usuarioId, foto, atual);
      setEstado("ok");
      router.refresh();
    } catch (e) {
      setErro((e as Error).message);
      setEstado("erro");
    }
  }

  async function remover() {
    if (!atual) return;
    setEstado("enviando");
    const supabase = supabaseNavegador();
    const { error } = await supabase.schema("core").from("usuario").update({ avatar_path: null }).eq("id", usuarioId);
    if (!error) await supabase.storage.from("avatares").remove([atual]);
    setEstado(error ? "erro" : "ok");
    if (error) setErro(error.message);
    router.refresh();
  }

  return (
    <div className="pilha">
      <EscolherFoto nome={nome} atual={atual} onFoto={aoEscolher} titulo="Sua foto de perfil" />
      {estado === "enviando" && <p className="suave">Salvando…</p>}
      {estado === "ok" && <p className="suave">Foto atualizada.</p>}
      {estado === "erro" && erro && <p className="erro">{erro}</p>}
      {atual && (
        <button type="button" className="secundario" onClick={remover}>
          Tirar minha foto
        </button>
      )}
    </div>
  );
}
