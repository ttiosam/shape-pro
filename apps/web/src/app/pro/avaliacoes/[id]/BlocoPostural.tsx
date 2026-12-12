"use client";

import { useEffect, useMemo, useState } from "react";
import { ACHADOS_POR_VISTA, GRAUS, VISTAS, type AchadoPostural, type Grau, type Vista } from "@shape/protocolos";
import { supabaseNavegador } from "@/lib/supabase/browser";

export interface FotoAvaliacao {
  id: string;
  vista: string;
  path: string;
  enviada_em: string;
}

export interface FotoPendente {
  vista: string;
  url: string;
}

export interface Postural {
  achados?: AchadoPostural[];
  observacoes?: string;
}

const NOME_VISTA = Object.fromEntries(VISTAS.map((v) => [v.codigo, v.nome])) as Record<string, string>;

/** Grade de alinhamento sobre a foto (linhas a cada 10% e eixo central). */
const GRADE: React.CSSProperties = {
  position: "absolute",
  inset: 0,
  pointerEvents: "none",
  backgroundImage: [
    "linear-gradient(to right, transparent calc(50% - 1px), rgba(198,244,50,.9) calc(50% - 1px), rgba(198,244,50,.9) calc(50% + 1px), transparent calc(50% + 1px))",
    "repeating-linear-gradient(to right, rgba(255,255,255,.35) 0 1px, transparent 1px 10%)",
    "repeating-linear-gradient(to bottom, rgba(255,255,255,.35) 0 1px, transparent 1px 10%)",
  ].join(","),
};

export function BlocoPostural(props: {
  alunoId: string;
  postural: Postural;
  fotos: FotoAvaliacao[];
  fotosPendentes: FotoPendente[];
  consentimentoFotos: boolean;
  editavel: boolean;
  onSalvar: (p: Postural) => void;
  onEnviarFoto: (vista: Vista, arquivo: File) => void;
  onRemoverFoto: (id: string) => void;
}) {
  const [achados, setAchados] = useState<AchadoPostural[]>(props.postural.achados ?? []);
  const [observacoes, setObservacoes] = useState(props.postural.observacoes ?? "");
  const [grade, setGrade] = useState(true);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [livre, setLivre] = useState<Record<string, { regiao: string; desvio: string }>>({});

  const caminhos = useMemo(() => props.fotos.map((f) => f.path), [props.fotos]);
  useEffect(() => {
    if (caminhos.length === 0 || !navigator.onLine) return;
    let vivo = true;
    supabaseNavegador()
      .storage.from("saude")
      .createSignedUrls(caminhos, 600)
      .then(({ data }) => {
        if (!vivo || !data) return;
        setUrls(Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string])));
      });
    return () => {
      vivo = false;
    };
  }, [caminhos]);

  const marcado = (vista: Vista, regiao: string, desvio: string) =>
    achados.some((x) => x.vista === vista && x.regiao === regiao && x.desvio === desvio);
  const alternar = (vista: Vista, regiao: string, desvio: string) =>
    setAchados((xs) =>
      marcado(vista, regiao, desvio)
        ? xs.filter((x) => !(x.vista === vista && x.regiao === regiao && x.desvio === desvio))
        : [...xs, { vista, regiao, desvio, grau: "leve" }],
    );
  const alterar = (i: number, campo: Partial<AchadoPostural>) => setAchados((xs) => xs.map((x, j) => (j === i ? { ...x, ...campo } : x)));

  return (
    <>
      <section className="cartao" style={{ marginBottom: 16 }}>
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Fotos</h2>
          <label className="check">
            <input type="checkbox" checked={grade} onChange={(e) => setGrade(e.target.checked)} />
            <span>Mostrar grade</span>
          </label>
        </div>
        {!props.consentimentoFotos && (
          <p className="aviso">
            O aluno não autorizou fotos de avaliação. Ele pode autorizar em Privacidade e consentimentos, no app. Sem a
            autorização, registre só os achados.
          </p>
        )}
        <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          {VISTAS.map((v) => {
            const daVista = props.fotos.filter((f) => f.vista === v.codigo);
            const pendentes = props.fotosPendentes.filter((f) => f.vista === v.codigo);
            return (
              <div key={v.codigo}>
                <strong>{v.nome}</strong>
                <p className="suave" style={{ fontSize: "0.85rem" }}>
                  {v.orientacao}
                </p>
                {daVista.map((f) => (
                  <div key={f.id} style={{ position: "relative", marginBottom: 8 }}>
                    {urls[f.path] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={urls[f.path]} alt={`Foto ${v.nome}`} style={{ width: "100%", display: "block", borderRadius: 8 }} />
                    ) : (
                      <div className="suave" style={{ aspectRatio: "3/4", display: "grid", placeItems: "center", border: "1px dashed var(--cor-borda)" }}>
                        Foto salva
                      </div>
                    )}
                    {grade && <div style={GRADE} />}
                    {props.editavel && (
                      <button type="button" className="secundario" style={{ position: "absolute", top: 6, right: 6 }} onClick={() => props.onRemoverFoto(f.id)}>
                        Remover
                      </button>
                    )}
                  </div>
                ))}
                {pendentes.map((f) => (
                  <div key={f.url} style={{ position: "relative", marginBottom: 8 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={`Foto ${v.nome} aguardando envio`} style={{ width: "100%", display: "block", borderRadius: 8, opacity: 0.7 }} />
                    {grade && <div style={GRADE} />}
                    <span className="etiqueta aviso" style={{ position: "absolute", top: 6, left: 6 }}>
                      aguardando conexão
                    </span>
                  </div>
                ))}
                {props.editavel && props.consentimentoFotos && (
                  <label className="botao secundario" style={{ display: "inline-block", cursor: "pointer" }}>
                    Tirar ou escolher foto
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) props.onEnviarFoto(v.codigo, f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2>Achados posturais</h2>
        <p className="suave">Toque nos achados observados em cada vista. É um registro descritivo, não um diagnóstico.</p>
        {VISTAS.map((v) => (
          <div key={v.codigo} style={{ marginBottom: 12 }}>
            <strong>{v.nome}</strong>
            <div className="linha" style={{ marginTop: 6 }}>
              {ACHADOS_POR_VISTA[v.codigo].map((s) => (
                <button
                  key={`${s.regiao}-${s.desvio}`}
                  type="button"
                  className={marcado(v.codigo, s.regiao, s.desvio) ? "" : "secundario"}
                  onClick={() => alternar(v.codigo, s.regiao, s.desvio)}
                >
                  {s.regiao}: {s.desvio}
                </button>
              ))}
            </div>
            <div className="linha" style={{ marginTop: 6 }}>
              <input
                placeholder="Região"
                value={livre[v.codigo]?.regiao ?? ""}
                onChange={(e) => setLivre((l) => ({ ...l, [v.codigo]: { regiao: e.target.value, desvio: l[v.codigo]?.desvio ?? "" } }))}
                style={{ width: 140 }}
              />
              <input
                placeholder="Outro achado"
                value={livre[v.codigo]?.desvio ?? ""}
                onChange={(e) => setLivre((l) => ({ ...l, [v.codigo]: { desvio: e.target.value, regiao: l[v.codigo]?.regiao ?? "" } }))}
              />
              <button
                type="button"
                className="secundario"
                disabled={!livre[v.codigo]?.desvio?.trim()}
                onClick={() => {
                  const l = livre[v.codigo]!;
                  setAchados((xs) => [...xs, { vista: v.codigo, regiao: l.regiao.trim() || "Outro", desvio: l.desvio.trim(), grau: "leve" }]);
                  setLivre((x) => ({ ...x, [v.codigo]: { regiao: "", desvio: "" } }));
                }}
              >
                Adicionar
              </button>
            </div>
          </div>
        ))}

        {achados.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Vista</th>
                <th>Achado</th>
                <th>Grau</th>
                <th>Observação</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {achados.map((x, i) => (
                <tr key={`${x.vista}-${x.regiao}-${x.desvio}-${i}`}>
                  <td>{NOME_VISTA[x.vista]}</td>
                  <td>
                    {x.regiao}: {x.desvio}
                  </td>
                  <td>
                    <select value={x.grau} onChange={(e) => alterar(i, { grau: e.target.value as Grau })} aria-label="Grau">
                      {GRAUS.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input value={x.obs ?? ""} onChange={(e) => alterar(i, { obs: e.target.value })} aria-label="Observação" />
                  </td>
                  <td>
                    <button type="button" className="secundario" onClick={() => setAchados((xs) => xs.filter((_, j) => j !== i))}>
                      Tirar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <label style={{ display: "block", marginTop: 12 }}>
          Observações gerais
          <textarea rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
        </label>
        <button type="button" style={{ marginTop: 8 }} onClick={() => props.onSalvar({ achados, observacoes })}>
          Salvar postural
        </button>
      </section>
    </>
  );
}
