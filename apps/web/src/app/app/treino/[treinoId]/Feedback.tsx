"use client";

import { useState } from "react";
import { ESCALA_BORG } from "@shape/protocolos";

export interface DadosFeedback {
  borg: number;
  dorLocal: string | null;
  dorIntensidade: number | null;
  naoFez: string[];
  comentario: string | null;
}

/** Feedback ao fim do treino: esforço (Borg 0 a 10), dor, exercícios não feitos e comentário. */
export function Feedback({
  exercicios,
  onEnviar,
}: {
  exercicios: { id: string; nome: string }[];
  onEnviar: (d: DadosFeedback) => Promise<{ erro?: string; offline?: boolean }>;
}) {
  const [borg, setBorg] = useState<number | null>(null);
  const [dor, setDor] = useState(false);
  const [local, setLocal] = useState("");
  const [intensidade, setIntensidade] = useState(3);
  const [naoFez, setNaoFez] = useState<string[]>([]);
  const [comentario, setComentario] = useState("");
  const [estado, setEstado] = useState<"editando" | "enviando" | "enviado" | "guardado">("editando");
  const [erro, setErro] = useState<string | null>(null);

  if (estado === "enviado" || estado === "guardado") {
    return (
      <p className="aviso" role="status">
        {estado === "enviado"
          ? "Feedback enviado ao seu profissional."
          : "Feedback guardado neste aparelho. Ele vai para o seu profissional quando a internet voltar."}
      </p>
    );
  }

  const enviar = async () => {
    if (borg == null) return setErro("Escolha o esforço de 0 a 10.");
    if (dor && local.trim().length < 2) return setErro("Diga onde doeu.");
    setErro(null);
    setEstado("enviando");
    const r = await onEnviar({
      borg,
      dorLocal: dor ? local.trim() : null,
      dorIntensidade: dor ? intensidade : null,
      naoFez,
      comentario: comentario.trim() || null,
    });
    if (r.erro) {
      setErro(r.erro);
      setEstado("editando");
    } else setEstado(r.offline ? "guardado" : "enviado");
  };

  return (
    <section className="cartao formulario" aria-label="Como foi o treino">
      <h2>Como foi o treino?</h2>
      <fieldset>
        <legend>Esforço percebido (escala de Borg, 0 a 10)</legend>
        <div className="escala-borg">
          {ESCALA_BORG.map((b) => (
            <button
              key={b.valor}
              type="button"
              className={borg === b.valor ? undefined : "secundario"}
              aria-pressed={borg === b.valor}
              onClick={() => setBorg(b.valor)}
              title={b.rotulo}
            >
              {b.valor}
            </button>
          ))}
        </div>
        {borg != null && <p className="suave">{ESCALA_BORG[borg]?.rotulo}</p>}
      </fieldset>
      <label className="linha">
        <input type="checkbox" checked={dor} onChange={(e) => setDor(e.target.checked)} /> Senti dor ou desconforto
      </label>
      {dor && (
        <div className="linha">
          <label>
            Onde
            <input value={local} onChange={(e) => setLocal(e.target.value)} maxLength={120} placeholder="ex.: joelho direito" />
          </label>
          <label>
            Intensidade: {intensidade}
            <input type="range" min={1} max={10} value={intensidade} onChange={(e) => setIntensidade(Number(e.target.value))} />
          </label>
        </div>
      )}
      {exercicios.length > 0 && (
        <fieldset>
          <legend>Exercícios que não consegui fazer</legend>
          {exercicios.map((e) => (
            <label key={e.id} className="linha">
              <input
                type="checkbox"
                checked={naoFez.includes(e.id)}
                onChange={(ev) => setNaoFez((l) => (ev.target.checked ? [...l, e.id] : l.filter((x) => x !== e.id)))}
              />{" "}
              {e.nome}
            </label>
          ))}
        </fieldset>
      )}
      <label>
        Comentário (opcional)
        <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={1000} rows={3} />
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <button type="button" disabled={estado === "enviando"} onClick={() => void enviar()}>
        Enviar feedback
      </button>
    </section>
  );
}
