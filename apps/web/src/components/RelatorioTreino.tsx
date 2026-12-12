import { ESCALA_BORG } from "@shape/protocolos";
import { formatarTempo } from "@/lib/treino";

export interface Relatorio {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  treino_nome: string;
  programa_nome: string;
  iniciada_em: string;
  concluida_em: string | null;
  duracao_s: number | null;
  exercicios: {
    id: string;
    nome: string;
    series_prescritas: number;
    repeticoes: string;
    carga_prescrita: number | null;
    series: { serie: number; repeticoes: number | null; carga_kg: number | null; trocou: boolean; exercicio_nome: string }[];
  }[];
  feedback: {
    borg: number;
    dor_local: string | null;
    dor_intensidade: number | null;
    nao_fez: string[];
    comentario: string | null;
    criado_em: string;
  } | null;
}

const kg = (v: number | null) => (v == null ? "—" : `${String(v).replace(".", ",")} kg`);

/** Relatório de um treino feito: séries, cargas e feedback do aluno. */
export function RelatorioTreino({ r }: { r: Relatorio }) {
  const feitas = r.exercicios.reduce((s, e) => s + e.series.length, 0);
  const prescritas = r.exercicios.reduce((s, e) => s + e.series_prescritas, 0);
  const volume = r.exercicios.reduce((s, e) => s + e.series.reduce((v, x) => v + (x.repeticoes ?? 0) * (x.carga_kg ?? 0), 0), 0);
  const f = r.feedback;
  return (
    <>
      <p>
        {new Date(r.iniciada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {r.programa_nome}
        <br />
        <strong>
          {feitas} de {prescritas} séries
        </strong>{" "}
        · {volume.toLocaleString("pt-BR")} kg de volume
        {r.duracao_s != null && ` · ${formatarTempo(r.duracao_s)}`}
        {!r.concluida_em && <span className="etiqueta aviso"> não concluído</span>}
      </p>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Feedback do aluno</h2>
        {f ? (
          <dl>
            <dt>Esforço (Borg)</dt>
            <dd>
              {f.borg} · {ESCALA_BORG[f.borg]?.rotulo}
            </dd>
            <dt>Dor ou desconforto</dt>
            <dd>{f.dor_local ? `${f.dor_local}, intensidade ${f.dor_intensidade} de 10` : "Não relatou"}</dd>
            {f.nao_fez.length > 0 && (
              <>
                <dt>Não conseguiu fazer</dt>
                <dd>{r.exercicios.filter((e) => f.nao_fez.includes(e.id)).map((e) => e.nome).join(", ")}</dd>
              </>
            )}
            {f.comentario && (
              <>
                <dt>Comentário</dt>
                <dd>{f.comentario}</dd>
              </>
            )}
          </dl>
        ) : (
          <p className="suave">O aluno não enviou feedback deste treino.</p>
        )}
      </section>

      <table>
        <thead>
          <tr>
            <th>Exercício</th>
            <th>Prescrito</th>
            <th>Feito</th>
          </tr>
        </thead>
        <tbody>
          {r.exercicios.map((e) => (
            <tr key={e.id}>
              <td>{e.nome}</td>
              <td>
                {e.series_prescritas} × {e.repeticoes}
                {e.carga_prescrita != null && ` · ${kg(e.carga_prescrita)}`}
              </td>
              <td>
                {e.series.length === 0 ? (
                  <span className="suave">não registrado</span>
                ) : (
                  e.series.map((s) => (
                    <div key={s.serie}>
                      {s.serie}ª: {s.repeticoes ?? "—"} rep · {kg(s.carga_kg)}
                      {s.trocou && <span className="suave"> · trocou por {s.exercicio_nome}</span>}
                    </div>
                  ))
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
