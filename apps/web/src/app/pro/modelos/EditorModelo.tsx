"use client";

import { useState, useTransition } from "react";
import { salvarModelo, type CampoModelo } from "./acoes";

const REGRAS: Record<CampoModelo["regra"], string> = {
  unica: "Valor único",
  melhor_maior: "Melhor tentativa (maior)",
  melhor_menor: "Melhor tentativa (menor)",
  media: "Média das tentativas",
  mediana: "Mediana das tentativas",
};

const vazio = (): CampoModelo => ({ codigo: "", rotulo: "", unidade: "", faixa: { min: 0, max: 100 }, tentativas: 1, regra: "unica" });

/** Código do campo a partir do rótulo: "Tempo 400 m" → "tempo_400_m". */
export function codigoDe(rotulo: string) {
  const c = rotulo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return /^[a-z]/.test(c) ? c : `c_${c}`;
}

export function EditorModelo(props: {
  inicial?: { id: string; nome: string; descricao: string | null; campos: CampoModelo[]; compartilhado: boolean };
}) {
  const [nome, setNome] = useState(props.inicial?.nome ?? "");
  const [descricao, setDescricao] = useState(props.inicial?.descricao ?? "");
  const [compartilhado, setCompartilhado] = useState(props.inicial?.compartilhado ?? false);
  const [campos, setCampos] = useState<CampoModelo[]>(props.inicial?.campos ?? [vazio()]);
  const [msg, setMsg] = useState<{ erro?: string; ok?: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const alterar = (i: number, x: Partial<CampoModelo>) => setCampos((cs) => cs.map((c, j) => (j === i ? { ...c, ...x } : c)));

  return (
    <div className="cartao formulario" style={{ maxWidth: "100%" }}>
      <label>
        Nome do modelo
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Corrida de 400 m" />
      </label>
      <label>
        Descrição e instruções
        <textarea rows={2} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={compartilhado} onChange={(e) => setCompartilhado(e.target.checked)} />
        <span>Disponível para os outros profissionais</span>
      </label>
      <table>
        <thead>
          <tr>
            <th>Campo</th>
            <th>Unidade</th>
            <th>Mín.</th>
            <th>Máx.</th>
            <th>Tentativas</th>
            <th>Resultado</th>
            <th>D/E</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {campos.map((c, i) => (
            <tr key={i}>
              <td>
                <input value={c.rotulo} onChange={(e) => alterar(i, { rotulo: e.target.value, codigo: codigoDe(e.target.value) })} aria-label="Rótulo" />
              </td>
              <td>
                <input value={c.unidade} onChange={(e) => alterar(i, { unidade: e.target.value })} style={{ width: 70 }} aria-label="Unidade" />
              </td>
              <td>
                <input inputMode="decimal" value={c.faixa.min} onChange={(e) => alterar(i, { faixa: { ...c.faixa, min: Number(e.target.value) } })} style={{ width: 70 }} aria-label="Mínimo" />
              </td>
              <td>
                <input inputMode="decimal" value={c.faixa.max} onChange={(e) => alterar(i, { faixa: { ...c.faixa, max: Number(e.target.value) } })} style={{ width: 70 }} aria-label="Máximo" />
              </td>
              <td>
                <input type="number" min={1} max={5} value={c.tentativas} onChange={(e) => alterar(i, { tentativas: Number(e.target.value) })} style={{ width: 60 }} aria-label="Tentativas" />
              </td>
              <td>
                <select value={c.regra} onChange={(e) => alterar(i, { regra: e.target.value as CampoModelo["regra"] })} aria-label="Regra do resultado">
                  {Object.entries(REGRAS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input type="checkbox" checked={Boolean(c.lados)} onChange={(e) => alterar(i, { lados: e.target.checked })} aria-label="Medir lados direito e esquerdo" />
              </td>
              <td>
                <button type="button" className="secundario" onClick={() => setCampos((cs) => cs.filter((_, j) => j !== i))}>
                  Tirar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="linha">
        <button type="button" className="secundario" onClick={() => setCampos((cs) => [...cs, vazio()])}>
          Adicionar campo
        </button>
        <button
          type="button"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await salvarModelo({ id: props.inicial?.id ?? null, nome, descricao, campos, compartilhado });
              setMsg(r.erro ? { erro: r.erro } : { ok: "Modelo salvo." });
            })
          }
        >
          Salvar modelo
        </button>
      </div>
      {msg?.erro && <p className="erro">{msg.erro}</p>}
      {msg?.ok && <p className="aviso">{msg.ok}</p>}
    </div>
  );
}
