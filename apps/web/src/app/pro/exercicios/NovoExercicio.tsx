"use client";

import { useState, useTransition } from "react";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { GRUPOS } from "@/lib/treino";
import { criarExercicio } from "./acoes";

/** Envia a mídia própria (imagem ou vídeo curto) para o bucket público de exercícios. */
export async function enviarMidia(usuarioId: string, arquivo: File): Promise<{ path?: string; erro?: string }> {
  if (arquivo.size > 25 * 1024 * 1024) return { erro: "Arquivo maior que 25 MB." };
  const ext = (arquivo.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${usuarioId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseNavegador().storage.from("exercicios").upload(path, arquivo, { contentType: arquivo.type || undefined });
  return error ? { erro: error.message } : { path };
}

export function NovoExercicio({ usuarioId }: { usuarioId: string }) {
  const [msg, setMsg] = useState<{ erro?: string; ok?: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  return (
    <form
      className="cartao formulario"
      action={(f) =>
        iniciar(async () => {
          let midia: string | null = null;
          const arquivo = f.get("midia") as File | null;
          if (arquivo && arquivo.size > 0) {
            const r = await enviarMidia(usuarioId, arquivo);
            if (r.erro) return setMsg({ erro: r.erro });
            midia = r.path!;
          }
          const r = await criarExercicio({
            nome: String(f.get("nome")),
            grupo: String(f.get("grupo")),
            equipamento: String(f.get("equipamento") ?? ""),
            instrucoes: String(f.get("instrucoes") ?? ""),
            midia_path: midia,
            compartilhado: f.get("compartilhado") === "on",
          });
          setMsg(r.erro ? { erro: r.erro } : { ok: "Exercício criado." });
        })
      }
    >
      <label>
        Nome
        <input name="nome" required minLength={2} maxLength={80} />
      </label>
      <label>
        Grupo
        <select name="grupo">
          {Object.entries(GRUPOS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Equipamento
        <input name="equipamento" placeholder="halteres, máquina, peso corporal..." />
      </label>
      <label>
        Instruções de execução
        <textarea name="instrucoes" rows={3} />
      </label>
      <label>
        Imagem ou vídeo curto (próprio)
        <input type="file" name="midia" accept="image/*,video/mp4,video/webm" />
      </label>
      <label className="check">
        <input type="checkbox" name="compartilhado" />
        <span>Disponível para os outros profissionais</span>
      </label>
      <button disabled={pendente}>{pendente ? "Salvando..." : "Criar exercício"}</button>
      {msg?.erro && <p className="erro">{msg.erro}</p>}
      {msg?.ok && <p className="aviso">{msg.ok}</p>}
    </form>
  );
}
