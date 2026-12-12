"use client";

import { useState } from "react";

export interface Pergunta {
  codigo: string;
  texto: string;
  tipo: "sim_nao" | "texto_curto" | "texto_longo" | "numero" | "escala" | "escolha" | "multipla";
  opcoes?: string[];
  obrigatoria?: boolean;
  parq?: boolean;
  secao?: string;
  ajuda?: string;
}

export const ORIENTACOES_PREPARO = [
  "Use roupa adequada para atividade física (bermuda ou short e top ou camiseta justa).",
  "Evite cafeína e cigarro nas 3 horas anteriores.",
  "Não faça exercício intenso nas 24 horas anteriores.",
  "Chegue alimentado de forma leve.",
];

/** Formulário de anamnese gerado a partir do modelo; usado pelo aluno e pelo profissional. */
export function FormAnamnese({
  perguntas,
  respostasIniciais,
  acao,
  rotuloEnviar,
  mostrarPreparo,
}: {
  perguntas: Pergunta[];
  respostasIniciais: Record<string, string>;
  acao: (form: FormData) => void | Promise<void>;
  rotuloEnviar: string;
  mostrarPreparo: boolean;
}) {
  const [respostas, setRespostas] = useState<Record<string, string>>(respostasIniciais);
  const definir = (c: string, v: string) => setRespostas((r) => ({ ...r, [c]: v }));
  const parqSim = perguntas.some((p) => p.parq && respostas[p.codigo] === "sim");
  const secoes = [...new Set(perguntas.map((p) => p.secao ?? ""))];

  return (
    <form className="formulario" action={acao} style={{ maxWidth: 640 }}>
      <input type="hidden" name="respostas" value={JSON.stringify(respostas)} />
      {secoes.map((secao) => (
        <fieldset key={secao} className="cartao" style={{ display: "grid", gap: 14 }}>
          {secao && <legend><strong>{secao}</strong></legend>}
          {perguntas
            .filter((p) => (p.secao ?? "") === secao)
            .map((p) => (
              <Campo key={p.codigo} p={p} valor={respostas[p.codigo] ?? ""} onChange={(v) => definir(p.codigo, v)} />
            ))}
        </fieldset>
      ))}

      {parqSim && (
        <p className="aviso" role="status">
          Você respondeu &quot;sim&quot; a uma pergunta de saúde. Tudo bem: o profissional vai conversar com você e
          pode pedir uma liberação médica antes dos testes de esforço.
        </p>
      )}

      {mostrarPreparo && (
        <div className="cartao">
          <strong>Como se preparar para a avaliação</strong>
          <ul>
            {ORIENTACOES_PREPARO.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          <label className="check">
            <input type="checkbox" name="preparo" required />
            <span>Li as orientações de preparo.</span>
          </label>
        </div>
      )}
      <button type="submit">{rotuloEnviar}</button>
    </form>
  );
}

function Campo({ p, valor, onChange }: { p: Pergunta; valor: string; onChange: (v: string) => void }) {
  const rotulo = (
    <span>
      {p.texto}
      {p.obrigatoria && <span className="aviso"> *</span>}
      {p.ajuda && <span className="suave"> · {p.ajuda}</span>}
    </span>
  );
  switch (p.tipo) {
    case "sim_nao":
      return (
        <div role="radiogroup" aria-label={p.texto} style={{ display: "grid", gap: 6 }}>
          {rotulo}
          <div className="linha">
            {(["sim", "nao"] as const).map((v) => (
              <label key={v} className="check">
                <input type="radio" name={p.codigo} value={v} checked={valor === v} onChange={() => onChange(v)} required={p.obrigatoria} />
                <span>{v === "sim" ? "Sim" : "Não"}</span>
              </label>
            ))}
          </div>
        </div>
      );
    case "texto_longo":
      return (
        <label>
          {rotulo}
          <textarea rows={3} value={valor} onChange={(e) => onChange(e.target.value)} required={p.obrigatoria} />
        </label>
      );
    case "numero":
      return (
        <label>
          {rotulo}
          <input inputMode="decimal" value={valor} onChange={(e) => onChange(e.target.value)} required={p.obrigatoria} />
        </label>
      );
    case "escala":
      return (
        <label>
          {rotulo} <strong>{valor || "—"}</strong>
          <input type="range" min={0} max={10} value={valor || "0"} onChange={(e) => onChange(e.target.value)} />
        </label>
      );
    case "escolha":
      return (
        <label>
          {rotulo}
          <select value={valor} onChange={(e) => onChange(e.target.value)} required={p.obrigatoria}>
            <option value="">Selecione</option>
            {p.opcoes?.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      );
    case "multipla": {
      const marcadas = new Set(valor ? valor.split("|") : []);
      return (
        <div style={{ display: "grid", gap: 6 }}>
          {rotulo}
          <div className="linha">
            {p.opcoes?.map((o) => (
              <label key={o} className="check">
                <input
                  type="checkbox"
                  checked={marcadas.has(o)}
                  onChange={(e) => {
                    const n = new Set(marcadas);
                    if (e.target.checked) n.add(o);
                    else n.delete(o);
                    onChange([...n].join("|"));
                  }}
                />
                <span>{o}</span>
              </label>
            ))}
          </div>
        </div>
      );
    }
    default:
      return (
        <label>
          {rotulo}
          <input value={valor} onChange={(e) => onChange(e.target.value)} required={p.obrigatoria} />
        </label>
      );
  }
}
