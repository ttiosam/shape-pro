"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { definirReavaliacao, registrarAnexo, removerAnexo, urlAnexo } from "./acoes";

export interface Anexo {
  id: string;
  tipo: string;
  nome: string;
  path: string;
  enviado_em: string;
}

const TIPOS: Record<string, string> = { laudo_vo2: "Laudo de ergoespirometria (VO2)", exame: "Exame", outro: "Outro" };

/** Reavaliação e anexos (laudos e exames). */
export function Fechamento(props: { avaliacaoId: string; alunoId: string; intervalo: number; anexos: Anexo[]; editavel: boolean }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const fazer = (f: () => Promise<{ erro?: string }>) =>
    iniciar(async () => {
      const r = await f();
      setErro(r.erro ?? null);
      if (!r.erro) router.refresh();
    });

  async function enviar(form: FormData) {
    const arquivo = form.get("arquivo") as File | null;
    if (!arquivo || arquivo.size === 0) return setErro("Escolha o arquivo.");
    const ext = (arquivo.name.split(".").pop() ?? "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
    const path = `${props.alunoId}/anexos/${crypto.randomUUID()}.${ext}`;
    fazer(async () => {
      const up = await supabaseNavegador().storage.from("saude").upload(path, arquivo, { contentType: arquivo.type || undefined });
      if (up.error) return { erro: `Falha ao enviar: ${up.error.message}` };
      return registrarAnexo(props.avaliacaoId, String(form.get("tipo")), String(form.get("nome") || arquivo.name), path);
    });
  }

  return (
    <section className="cartao" style={{ marginTop: 24 }}>
      <h2>Reavaliação e anexos</h2>
      <label className="linha">
        Reavaliar em
        <select
          value={props.intervalo}
          disabled={!props.editavel || pendente}
          onChange={(e) => fazer(() => definirReavaliacao(props.avaliacaoId, Number(e.target.value)))}
        >
          {[30, 45, 60, 90, 120, 180].map((d) => (
            <option key={d} value={d}>
              {d} dias
            </option>
          ))}
          {![30, 45, 60, 90, 120, 180].includes(props.intervalo) && <option value={props.intervalo}>{props.intervalo} dias</option>}
        </select>
      </label>

      {props.anexos.length > 0 && (
        <table style={{ marginTop: 8 }}>
          <tbody>
            {props.anexos.map((x) => (
              <tr key={x.id}>
                <td>{x.nome}</td>
                <td className="suave">{TIPOS[x.tipo] ?? x.tipo}</td>
                <td>
                  <button
                    type="button"
                    className="secundario"
                    onClick={async () => {
                      const r = await urlAnexo(x.path);
                      if (r.url) window.open(r.url, "_blank", "noopener");
                      else setErro(r.erro ?? "Não foi possível abrir");
                    }}
                  >
                    Abrir
                  </button>
                  {props.editavel && (
                    <button type="button" className="secundario" disabled={pendente} onClick={() => fazer(() => removerAnexo(props.avaliacaoId, x.id))}>
                      Remover
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {props.editavel && (
        <form action={enviar} className="linha" style={{ marginTop: 8 }}>
          <select name="tipo" aria-label="Tipo de anexo">
            {Object.entries(TIPOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input name="nome" placeholder="Nome (opcional)" />
          <input type="file" name="arquivo" accept="application/pdf,image/*" required />
          <button className="secundario" disabled={pendente}>
            Anexar
          </button>
        </form>
      )}
      {erro && <p className="erro">{erro}</p>}
    </section>
  );
}
