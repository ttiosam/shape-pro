import {
  casasDaUnidade,
  dataHoraBR,
  diferencaTexto,
  NOME_DIRECAO,
  num,
  SIMBOLO_DIRECAO,
  type LinhaComparacao,
} from "@/lib/avaliacao-fisica";
import type { Comparacao } from "@/lib/comparacao";

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

function valor(v: number | undefined, unidade: string) {
  if (v == null) return "—";
  return `${num(v, casasDaUnidade(unidade))}${unidade === "%" ? "%" : unidade ? ` ${unidade}` : ""}`;
}

/** Histórico, seleção de duas avaliações, tabela de diferenças e fotos lado a lado. */
export function ComparacaoAvaliacoes({ c, acao }: { c: Comparacao; acao: string }) {
  if (c.historico.length === 0) return <p className="suave">Ainda não há avaliações assinadas.</p>;
  const grupos = [...new Set(c.linhas.map((l) => l.grupo))];
  return (
    <>
      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2>Histórico</h2>
        <ol className="historico">
          {c.historico.map((h, i) => (
            <li key={h.id}>
              <strong>{i === 0 ? "Avaliação inicial" : `${i + 1}ª avaliação`}</strong> · {dataCurta(h.realizada_em)}
              {h.versao > 1 ? ` (versão ${h.versao})` : ""}
              {h.assinatura_nome ? <span className="suave"> · {h.assinatura_nome}</span> : null}
            </li>
          ))}
        </ol>
        {c.historico.length > 1 && (
          <form method="get" action={acao} className="linha">
            <label>
              Comparar
              <select name="de" defaultValue={c.antes?.id}>
                {c.historico.map((h) => (
                  <option key={h.id} value={h.id}>
                    {dataHoraBR(h.realizada_em)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              com
              <select name="para" defaultValue={c.depois?.id}>
                {c.historico.map((h) => (
                  <option key={h.id} value={h.id}>
                    {dataHoraBR(h.realizada_em)}
                  </option>
                ))}
              </select>
            </label>
            <button>Comparar</button>
          </form>
        )}
      </section>

      {c.historico.length < 2 && <p className="suave">A comparação aparece a partir da segunda avaliação assinada.</p>}

      {c.antes && c.depois && c.antes.id !== c.depois.id && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>
            {dataCurta(c.antes.realizada_em)} → {dataCurta(c.depois.realizada_em)}
          </h2>
          <p className="suave pequeno">
            ▲ aumentou · ▼ reduziu · = estável. Aumento ou redução não quer dizer melhora ou piora: a leitura depende do objetivo de cada aluno
            (por exemplo, ganhar massa ou reduzir gordura).
          </p>
          <div className="tabela-rolavel">
            <table className="tabela-comparacao">
              <thead>
                <tr>
                  <th>Indicador</th>
                  <th>{dataCurta(c.antes.realizada_em)}</th>
                  <th>{dataCurta(c.depois.realizada_em)}</th>
                  <th>Diferença</th>
                  <th>Evolução</th>
                </tr>
              </thead>
              {grupos.map((g) => (
                <tbody key={g}>
                  <tr>
                    <th colSpan={5} className="grupo">
                      {g}
                    </th>
                  </tr>
                  {c.linhas
                    .filter((l) => l.grupo === g)
                    .map((l: LinhaComparacao) => (
                      <tr key={l.codigo}>
                        <td>
                          {l.rotulo}
                          {l.observacao && <div className="suave pequeno">{l.observacao}</div>}
                        </td>
                        <td>{valor(l.antes, l.unidade)}</td>
                        <td>{valor(l.depois, l.unidade)}</td>
                        <td>
                          {diferencaTexto(l)}
                          {l.diferencaPercentual != null && l.direcao !== "estavel" && (
                            <span className="suave pequeno"> ({l.diferencaPercentual > 0 ? "+" : "−"}{num(Math.abs(l.diferencaPercentual))}%)</span>
                          )}
                        </td>
                        <td>
                          {l.direcao ? (
                            <span className={`tendencia ${l.direcao}`}>
                              <span aria-hidden>{SIMBOLO_DIRECAO[l.direcao]}</span> {NOME_DIRECAO[l.direcao]}
                            </span>
                          ) : (
                            <span className="suave">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>
      )}

      {c.fotos.length > 0 && c.antes && c.depois && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Fotos lado a lado</h2>
          {c.fotos.map((f) => (
            <div key={f.vista} style={{ marginBottom: 12 }}>
              <strong>{f.nome}</strong>
              <div className="fotos-lado-a-lado">
                {[
                  { url: f.antes, data: c.antes!.realizada_em },
                  { url: f.depois, data: c.depois!.realizada_em },
                ].map((x, i) => (
                  <figure key={i}>
                    {x.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.url} alt={`${f.nome} em ${dataCurta(x.data)}`} />
                    ) : (
                      <div className="foto-vazia suave">sem foto</div>
                    )}
                    <figcaption className="suave pequeno">{dataCurta(x.data)}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {c.linhaDoTempo.some((l) => l.fotos.length > 1) && (
        <section className="cartao">
          <h2>Evolução cronológica</h2>
          {c.linhaDoTempo.map((l) => (
            <div key={l.vista} style={{ marginBottom: 12 }}>
              <strong>{l.nome}</strong>
              <div className="linha-do-tempo">
                {l.fotos.map((f) => (
                  <figure key={f.avaliacao_id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={`${l.nome} em ${dataCurta(f.data)}`} loading="lazy" />
                    <figcaption className="suave pequeno">{dataCurta(f.data)}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
