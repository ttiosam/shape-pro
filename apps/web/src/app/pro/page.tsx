import Link from "next/link";
import { engajamento, saude } from "@/lib/dados";
import { ORDEM_STATUS, STATUS_RETENCAO, TIPOS_EVENTO, horaBrasilia, type StatusRetencao } from "@/lib/acompanhamento";

export const dynamic = "force-dynamic";

interface Aluno {
  aluno_id: string;
  nome: string;
  sexo: string;
  idade: number;
  consentimento_saude: boolean;
  ultima_avaliacao: string | null;
  anamneses_pendentes: number;
}
interface Retencao {
  aluno_id: string;
  status: StatusRetencao;
  desde: string;
  dias_sem_atividade: number;
  motivo: string;
  feedbacks_nao_lidos: number;
}
interface Feedback {
  execucao_id: string;
  aluno_nome: string;
  treino_nome: string;
  criado_em: string;
  borg: number;
  com_dor: boolean;
  nao_fez: number;
}
interface PainelProfissional {
  alunos: number;
  avaliacoes_mes: number;
  rascunhos: number;
  anamneses_para_revisar: number;
  reavaliacoes_atrasadas: number;
  reavaliacoes_30d: number;
  programas_rascunho: number;
  alunos_sem_programa: number;
  treinos_alunos_7d: number;
}

const INDICADORES: { chave: keyof PainelProfissional; rotulo: string; atencao?: boolean; link?: string }[] = [
  { chave: "alunos", rotulo: "Alunos" },
  { chave: "avaliacoes_mes", rotulo: "Avaliações assinadas no mês" },
  { chave: "treinos_alunos_7d", rotulo: "Treinos dos alunos em 7 dias" },
  { chave: "reavaliacoes_atrasadas", rotulo: "Reavaliações atrasadas", atencao: true, link: "/pro/agenda" },
  { chave: "reavaliacoes_30d", rotulo: "Reavaliações nos próximos 30 dias", link: "/pro/agenda" },
  { chave: "rascunhos", rotulo: "Avaliações em rascunho", atencao: true },
  { chave: "anamneses_para_revisar", rotulo: "Anamneses para revisar", atencao: true },
  { chave: "alunos_sem_programa", rotulo: "Alunos sem treino publicado", atencao: true },
  { chave: "programas_rascunho", rotulo: "Treinos em rascunho" },
];

interface Evento {
  id: string | null;
  tipo: string;
  aluno_nome: string;
  inicio: string;
  local: string | null;
  status: string;
  previsto: boolean;
}

export default async function MeusAlunos({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const filtro = (ORDEM_STATUS as string[]).includes(status ?? "") ? (status as StatusRetencao) : null;
  const db = await saude();
  const eng = await engajamento();
  const [alunosR, retencaoR, feedbacksR, agendaR, painelR, revisarR] = await Promise.all([
    db.rpc("meus_alunos"),
    eng.rpc("painel_retencao"),
    db.rpc("feedbacks_nao_lidos"),
    eng.rpc("agenda", { p_de: new Date().toISOString(), p_ate: new Date(Date.now() + 86_400_000).toISOString() }),
    db.rpc("painel_profissional"),
    db.rpc("treinos_para_revisar"),
  ]);
  const revisar = (revisarR.data ?? []) as { aluno_id: string; aluno_nome: string; avaliacao_em: string; programa_id: string; programa_nome: string }[];
  const painel = painelR.data as PainelProfissional | null;
  const alunos = (alunosR.data ?? []) as Aluno[];
  const retencao = new Map(((retencaoR.data ?? []) as Retencao[]).map((r) => [r.aluno_id, r]));
  const contagem = Object.fromEntries(ORDEM_STATUS.map((s) => [s, [...retencao.values()].filter((r) => r.status === s).length]));
  const lista = alunos.filter((a) => !filtro || retencao.get(a.aluno_id)?.status === filtro);
  const feedbacks = (feedbacksR.data ?? []) as Feedback[];
  const agenda = ((agendaR.data ?? []) as Evento[]).filter((e) => !e.previsto && e.status === "agendado");

  return (
    <main>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <h1>Meus alunos</h1>
        <div className="linha">
          <Link className="botao secundario" href="/pro/exercicios">
            Biblioteca de exercícios
          </Link>
          <Link className="botao secundario" href="/pro/modelos">
            Modelos de avaliação personalizada
          </Link>
        </div>
      </div>
      {alunosR.error && <p className="erro">{alunosR.error.message}</p>}
      {painel && (
        <div className="indicadores" style={{ marginBottom: 16 }}>
          {INDICADORES.map((i) => {
            const valor = painel[i.chave];
            const conteudo = (
              <>
                <span className="suave">{i.rotulo}</span>
                <strong className={i.atencao && valor > 0 ? "atencao" : undefined}>{valor}</strong>
              </>
            );
            return (
              <div key={i.chave} className="cartao indicador">
                {i.link && valor > 0 ? <Link href={i.link}>{conteudo}</Link> : conteudo}
              </div>
            );
          })}
        </div>
      )}

      {revisar.length > 0 && (
        <section className="cartao destaque" style={{ marginBottom: 16 }}>
          <h2 style={{ marginTop: 0 }}>Treinos para revisar</h2>
          <p className="suave pequeno">Estes alunos fizeram uma avaliação depois que o treino atual foi publicado.</p>
          <table>
            <tbody>
              {revisar.map((r) => (
                <tr key={r.aluno_id}>
                  <td>
                    <Link href={`/pro/alunos/${r.aluno_id}`}>{r.aluno_nome}</Link>
                  </td>
                  <td className="suave">avaliado em {new Date(r.avaliacao_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                  <td>
                    <Link href={`/pro/programas/${r.programa_id}`}>{r.programa_nome}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="graficos" style={{ marginBottom: 16 }}>
        <section className="cartao">
          <h2 style={{ marginTop: 0 }}>Próximas 24 horas</h2>
          {agenda.length === 0 ? (
            <p className="suave">Nada agendado.</p>
          ) : (
            <ul>
              {agenda.map((e) => (
                <li key={e.id}>
                  {horaBrasilia(e.inicio)} · {TIPOS_EVENTO[e.tipo]} · {e.aluno_nome}
                  {e.local && <span className="suave"> · {e.local}</span>}
                </li>
              ))}
            </ul>
          )}
          <Link href="/pro/agenda" className="botao secundario">Abrir agenda</Link>
        </section>
        <section className="cartao">
          <h2 style={{ marginTop: 0 }}>Feedbacks para ler</h2>
          {feedbacks.length === 0 ? (
            <p className="suave">Nenhum feedback novo.</p>
          ) : (
            <ul>
              {feedbacks.slice(0, 8).map((f) => (
                <li key={f.execucao_id}>
                  <Link href={`/pro/execucoes/${f.execucao_id}`}>
                    {f.aluno_nome} · {f.treino_nome}
                  </Link>{" "}
                  <span className="suave">Borg {f.borg}</span>
                  {f.com_dor && <span className="etiqueta aviso"> dor</span>}
                  {f.nao_fez > 0 && <span className="etiqueta"> {f.nao_fez} não feito(s)</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <nav className="linha" aria-label="Filtrar por status" style={{ marginBottom: 8 }}>
        <Link className={filtro ? "botao secundario" : "botao"} href="/pro">
          Todos ({alunos.length})
        </Link>
        {ORDEM_STATUS.map((s) => (
          <Link key={s} className={filtro === s ? "botao" : "botao secundario"} href={`/pro?status=${s}`}>
            {STATUS_RETENCAO[s].nome} ({contagem[s]})
          </Link>
        ))}
      </nav>

      {alunos.length === 0 && <p className="suave">Nenhum aluno vinculado. O vínculo é feito pela SHAPE no painel do admin.</p>}
      <table>
        <thead>
          <tr>
            <th>Aluno</th>
            <th>Status</th>
            <th>Última avaliação</th>
            <th>Pendências</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((a) => {
            const r = retencao.get(a.aluno_id);
            return (
              <tr key={a.aluno_id}>
                <td>
                  <Link href={`/pro/alunos/${a.aluno_id}`}>
                    <strong>{a.nome}</strong>
                  </Link>
                  <br />
                  <span className="suave">
                    {a.idade} anos · {a.sexo}
                  </span>
                </td>
                <td>
                  {r ? (
                    <>
                      <span className={`etiqueta ${STATUS_RETENCAO[r.status].classe}`}>{STATUS_RETENCAO[r.status].nome}</span>
                      <br />
                      <span className="suave">{r.motivo}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{a.ultima_avaliacao ? new Date(a.ultima_avaliacao).toLocaleDateString("pt-BR") : "Nunca avaliado"}</td>
                <td>
                  {!a.consentimento_saude && <span className="etiqueta aviso">Sem consentimento de saúde</span>}{" "}
                  {a.anamneses_pendentes > 0 && <span className="etiqueta">{a.anamneses_pendentes} anamnese(s) para revisar</span>}{" "}
                  {r && r.feedbacks_nao_lidos > 0 && <span className="etiqueta">{r.feedbacks_nao_lidos} feedback(s)</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="suave">
        O status considera treinos concluídos, feedbacks e dias sem atividade. Os critérios são definidos pela SHAPE.
      </p>
    </main>
  );
}
