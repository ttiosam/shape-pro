"use client";

import { useState } from "react";
import { TIPOS_CONTA, type TipoConta } from "@/lib/regras";
import { definirTipoConta } from "../../acoes";

const UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");
const GRUPOS = [
  { id: "aluno", titulo: "Aluno" },
  { id: "profissional", titulo: "Profissional" },
  { id: "equipe", titulo: "Equipe e parceiros" },
] as const;
const COM_REGISTRO: TipoConta[] = ["CREF", "CRM", "CREFITO", "CRN"];

export function FormTipoConta({
  usuario,
  atual,
  sugerido,
  conselhoRegistro,
  registro,
  uf,
  motivo,
  voltar,
}: {
  usuario: string;
  atual: TipoConta | null;
  /** Tipo pré-selecionado (ex.: o conselho que a pessoa pediu no cadastro). */
  sugerido?: TipoConta | null;
  /** Conselho do registro já salvo, para preencher número e UF. */
  conselhoRegistro?: string | null;
  registro: string | null;
  uf: string | null;
  motivo: string | null;
  voltar: string;
}) {
  const [tipo, setTipo] = useState<TipoConta | null>(sugerido ?? atual);
  const pedeRegistro = tipo !== null && COM_REGISTRO.includes(tipo);
  const conselho = tipo ?? "";

  return (
    <form action={definirTipoConta} className="opcoes-tipo">
      <input type="hidden" name="usuario" value={usuario} />
      <input type="hidden" name="voltar" value={voltar} />
      {GRUPOS.map((g) => (
        <fieldset key={g.id}>
          <legend>{g.titulo}</legend>
          <div className="grade-opcoes">
            {(Object.entries(TIPOS_CONTA) as [TipoConta, (typeof TIPOS_CONTA)[TipoConta]][])
              .filter(([, t]) => t.grupo === g.id)
              .map(([valor, t]) => (
                <label key={valor} className="opcao">
                  <input
                    type="radio"
                    name="tipo"
                    value={valor}
                    checked={tipo === valor}
                    onChange={() => setTipo(valor)}
                    required
                  />
                  <span>
                    <strong>
                      {t.nome}
                      {valor === atual && <span className="etiqueta" style={{ marginLeft: 6 }}>atual</span>}
                    </strong>
                    <small>{t.descricao}</small>
                  </span>
                </label>
              ))}
          </div>
        </fieldset>
      ))}

      {pedeRegistro && (
        <div className="cartao" style={{ background: "var(--grad-escuro)" }}>
          <p style={{ marginTop: 0 }}>
            <strong>Registro no conselho</strong>{" "}
            <span className="suave">
              Confira no site do conselho regional antes de salvar: o acesso fica liberado na hora.
            </span>
          </p>
          <div className="campos">
            <label>
              Número do {conselho}
              <input
                name="registro"
                required
                defaultValue={conselho === conselhoRegistro ? (registro ?? "") : ""}
                placeholder={conselho === "CREF" ? "000000-G" : "12345"}
                autoComplete="off"
              />
            </label>
            <label>
              UF
              <select name="uf" required defaultValue={conselho === conselhoRegistro ? (uf ?? "") : ""}>
                <option value="" disabled>
                  Escolha
                </option>
                {UFS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {tipo === "LIBERADO_ADMIN" && (
        <label>
          Motivo da liberação
          <input name="motivo" required minLength={3} defaultValue={motivo ?? ""} placeholder="Ex.: fisiologista do exercício da loja" />
        </label>
      )}

      <div className="acoes-form">
        <button disabled={tipo === null}>Salvar tipo de conta</button>
        {tipo !== atual && tipo !== null && (
          <span className="suave">
            Vai mudar de <strong>{atual ? TIPOS_CONTA[atual].nome : "—"}</strong> para{" "}
            <strong>{TIPOS_CONTA[tipo].nome}</strong>.
          </span>
        )}
      </div>
    </form>
  );
}
