import type { Resumo } from "@/lib/resumo";
import { textoRegistro } from "@/lib/regras";

/** Resumo da avaliação em HTML (tela do profissional, do aluno e do link). */
export function ResumoAvaliacao({ resumo: r }: { resumo: Resumo }) {
  const h = r.cabecalho;
  return (
    <article>
      <h1>{h.aluno}</h1>
      <p className="suave">
        {h.idade} anos · {h.sexo} · avaliação de {h.data ?? "—"}
        {h.versao > 1 ? ` · versão ${h.versao}` : ""}
      </p>
      {h.proximaReavaliacao && <p>Próxima reavaliação: <strong>{h.proximaReavaliacao}</strong></p>}

      {r.secoes.map((s) => (
        <section key={s.bloco} className="cartao" style={{ marginBottom: 16 }}>
          <h2>{s.titulo}</h2>
          {s.testes.map((t) => (
            <div key={t.nome}>
              {s.testes.length > 1 || t.nome !== s.titulo ? <h3>{t.nome}</h3> : null}
              <table>
                <tbody>
                  {t.itens.map((i) => (
                    <tr key={i.codigo}>
                      <td>{i.rotulo}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <strong>{i.valor}</strong> {i.unidade}
                      </td>
                      <td className="suave">{i.classificacao ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      ))}

      {r.composicao.length > 0 && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Composição corporal por protocolo</h2>
          <table>
            <thead>
              <tr>
                <th>Protocolo</th>
                <th>% gordura</th>
                <th>Massa gorda</th>
                <th>Massa livre de gordura</th>
                <th>Peso para a meta</th>
              </tr>
            </thead>
            <tbody>
              {r.composicao.map((l) => (
                <tr key={l.protocolo}>
                  <td>{l.protocolo}</td>
                  <td>{l.percentualGordura ? `${l.percentualGordura}%` : "—"}</td>
                  <td>{l.massaGorda ? `${l.massaGorda} kg` : "—"}</td>
                  <td>{l.massaMagra ? `${l.massaMagra} kg` : "—"}</td>
                  <td>{l.pesoMeta ? `${l.pesoMeta} kg` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="suave">Protocolos diferentes dão valores diferentes; compare sempre pelo mesmo protocolo.</p>
        </section>
      )}

      {r.zonas.length > 0 && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Zonas de treino</h2>
          <table>
            <tbody>
              {r.zonas.map((z) => (
                <tr key={z.zona}>
                  <td>{z.zona}</td>
                  <td>{z.nome}</td>
                  <td>{z.faixa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {r.postural.length > 0 && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Avaliação postural</h2>
          <table>
            <tbody>
              {r.postural.map((p, i) => (
                <tr key={i}>
                  <td>{p.vista}</td>
                  <td>
                    {p.achado}
                    {p.obs ? <span className="suave"> · {p.obs}</span> : null}
                  </td>
                  <td>{p.grau}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.observacoesPosturais && <p>{r.observacoesPosturais}</p>}
          <p className="suave">Registro descritivo de observação visual; não é diagnóstico.</p>
        </section>
      )}

      {r.observacoes && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Observações do profissional</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{r.observacoes}</p>
        </section>
      )}
      {r.referencias.length > 0 && (
        <section style={{ marginBottom: 16 }}>
          <h2>Referências</h2>
          <ul className="suave">
            {r.referencias.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      <p>
        Assinada por <strong>{h.profissional ?? "—"}</strong> · {textoRegistro(h.cref) || "—"}
      </p>
    </article>
  );
}
