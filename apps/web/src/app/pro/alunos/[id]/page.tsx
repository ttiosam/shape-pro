import Link from "next/link";
import { redirect } from "next/navigation";
import { core, saude, treinoCatalogo } from "@/lib/dados";
import { formatarTempo } from "@/lib/treino";
import { textoRegistro } from "@/lib/regras";
import { MAX_METAS, montarMetas, type Ciclo } from "@/lib/ciclo";
import { indicadoresDaAvaliacao, medidasDepoisDoCiclo } from "@/lib/comparacao";
import { CicloAvaliacao } from "@/components/CicloAvaliacao";

export const dynamic = "force-dynamic";

interface Aluno {
  aluno_id: string;
  nome: string;
  idade: number;
  sexo: string;
  consentimento_saude: boolean;
}
interface Avaliacao {
  id: string;
  status: string;
  origem: string;
  bateria_codigo: string | null;
  versao: number;
  criada_em: string;
  realizada_em?: string;
  assinada_em: string | null;
}
interface Programa {
  id: string;
  nome: string;
  status: string;
  publicado_em: string | null;
  assinatura_cref: string | null;
  criado_em: string;
}
interface Execucao {
  id: string;
  treino_nome: string;
  iniciada_em: string;
  concluida_em: string | null;
  duracao_s: number | null;
  series: number;
  volume_kg: number;
}
interface Envio {
  id: string;
  modelo_nome: string;
  status: string;
  parq_algum_sim: boolean | null;
  enviada_em: string;
}

const TIPOS = [
  { bloco: 1, nome: "Anamnese" },
  { bloco: 2, nome: "Morfológica" },
  { bloco: 5, nome: "Postural" },
  { bloco: 6, nome: "Neuromotora" },
];

export default async function Aluno({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { erro, ok } = await searchParams;
  const db = await saude();
  const { data: alunos } = await db.rpc("meus_alunos");
  const aluno = ((alunos ?? []) as Aluno[]).find((a) => a.aluno_id === id);
  if (!aluno) redirect("/pro");
  // Só profissional de educação física (CREF) prescreve treino e conversa com o aluno;
  // os demais (CRM, CREFITO, CRN, liberados pelo admin) entram como avaliadores.
  const educador = (await (await core()).rpc("eh_educador_fisico")).data === true;

  const cat = await treinoCatalogo();
  const [avaliacoes, envios, modelos, baterias, online, proxima, programas, execucoes, modelosTreino, nutris, acessosNutri] = await Promise.all([
    aluno.consentimento_saude ? db.rpc("listar_avaliacoes", { p_aluno: id }) : Promise.resolve({ data: [] }),
    aluno.consentimento_saude ? db.rpc("listar_anamneses", { p_aluno: id }) : Promise.resolve({ data: [] }),
    db.from("anamnese_modelo").select("id, nome, tipo").eq("arquivado", false).order("nome"),
    db.from("bateria").select("codigo, nome").eq("ativa", true).order("nome"),
    aluno.consentimento_saude ? db.rpc("listar_avaliacoes_online", { p_aluno: id }) : Promise.resolve({ data: [] }),
    aluno.consentimento_saude ? db.rpc("proxima_reavaliacao", { p_aluno: id }) : Promise.resolve({ data: null }),
    aluno.consentimento_saude ? db.rpc("listar_programas", { p_aluno: id }) : Promise.resolve({ data: [] }),
    aluno.consentimento_saude ? db.rpc("historico_execucoes", { p_aluno: id, p_limite: 10 }) : Promise.resolve({ data: [] }),
    cat.from("modelo_treino").select("id, nome").order("nome"),
    db.rpc("nutricionistas_parceiros"),
    aluno.consentimento_saude ? db.rpc("acessos_nutricionista", { p_aluno: id }) : Promise.resolve({ data: [] }),
  ]);
  const [{ data: cicloR }, { data: alunoCore }, { data: lojasR }] = await Promise.all([
    aluno.consentimento_saude ? db.rpc("ciclo_atual", { p_aluno: id }) : Promise.resolve({ data: null }),
    (await core()).from("usuario").select("loja_referencia_id").eq("id", id).maybeSingle(),
    (await core()).from("loja").select("id, nome, cidade").eq("ativa", true).order("nome"),
  ]);
  const ciclo = cicloR as Ciclo | null;
  const [indicadores, medidas] = ciclo
    ? await Promise.all([indicadoresDaAvaliacao(ciclo.avaliacao.id), medidasDepoisDoCiclo(id, ciclo)])
    : [[], null];
  const lojas = (lojasR ?? []) as { id: string; nome: string; cidade: string | null }[];
  const lojaAluno = lojas.find((l) => l.id === (alunoCore as { loja_referencia_id: string | null } | null)?.loja_referencia_id);
  const pedidosOnline = (online.data ?? []) as { id: string; status: string; enviada_em: string; respondida_em: string | null; avaliacao_id: string | null }[];
  const ultimoEnvio = ((envios.data ?? []) as Envio[]).find((e) => e.status !== "enviada");

  async function definirLoja(form: FormData) {
    "use server";
    const { error } = await (await core()).rpc("definir_loja_referencia", { p_loja: String(form.get("loja") ?? ""), p_usuario: id });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : "ok=Loja de referência registrada."}`);
  }

  async function salvarMetas(form: FormData) {
    "use server";
    const avaliacao = String(form.get("avaliacao") ?? "");
    const linhas = Array.from({ length: MAX_METAS }, (_, i) => ({
      indicador: String(form.get(`indicador_${i}`) ?? ""),
      alvo: String(form.get(`alvo_${i}`) ?? ""),
      prazo: String(form.get(`prazo_${i}`) ?? ""),
    }));
    const { metas, erro: e } = montarMetas(linhas, await indicadoresDaAvaliacao(avaliacao));
    if (e) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(e)}#metas`);
    const { error } = await (await saude()).rpc("definir_metas", { p_avaliacao: avaliacao, p_metas: metas });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : metas.length ? "ok=Metas do ciclo salvas. O aluno foi avisado." : "ok=Metas removidas."}#metas`);
  }

  async function enviarAnamnese(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("enviar_anamnese", { p_aluno: id, p_modelo: String(form.get("modelo")) });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : "ok=Anamnese enviada ao aluno."}`);
  }

  async function novaAvaliacao(form: FormData) {
    "use server";
    const bateria = String(form.get("bateria") ?? "") || null;
    const envio = String(form.get("envio") ?? "") || null;
    const bloco = String(form.get("bloco") ?? "1");
    const { data, error } = await (await saude()).rpc("criar_avaliacao", {
      p_aluno: id,
      p_bateria: bateria,
      p_origem: bloco === "10" ? "personalizada" : "presencial",
      p_anamnese_envio: envio,
    });
    if (error) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/avaliacoes/${data}?bloco=${bloco}`);
  }

  async function novaAvaliacaoFisica() {
    "use server";
    const { data, error } = await (await saude()).rpc("criar_avaliacao", { p_aluno: id, p_bateria: null, p_origem: "presencial", p_anamnese_envio: null });
    if (error) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/avaliacoes/${data}/etapas`);
  }

  async function novoPrograma(form: FormData) {
    "use server";
    const { data, error } = await (await saude()).rpc("criar_programa", {
      p_aluno: id,
      p_nome: String(form.get("nome") ?? "").trim() || "Programa de treino",
      p_modelo: String(form.get("modelo") ?? "") || null,
    });
    if (error) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/programas/${data}`);
  }

  async function convidarNutri(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("convidar_nutricionista", { p_aluno: id, p_nutricionista: String(form.get("nutri")) });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : "ok=Convite enviado. O acesso só vale depois que o aluno aceitar."}`);
  }

  async function pedirOnline(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("enviar_avaliacao_online", {
      p_aluno: id,
      p_instrucoes: String(form.get("instrucoes") ?? ""),
    });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : "ok=Avaliação online enviada ao aluno."}`);
  }

  async function converterOnline(form: FormData) {
    "use server";
    const { data, error } = await (await saude()).rpc("converter_avaliacao_online", { p_id: String(form.get("online")) });
    if (error) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/avaliacoes/${data}?bloco=3`);
  }

  return (
    <main>
      <h1>{aluno.nome}</h1>
      <p className="suave">
        {aluno.idade} anos · {aluno.sexo}
      </p>
      {!ciclo && proxima.data && (
        <p>
          Próxima reavaliação: <strong>{new Date(`${proxima.data}T12:00:00`).toLocaleDateString("pt-BR")}</strong>
        </p>
      )}
      {lojaAluno ? (
        <p className="suave pequeno">Loja de referência: {lojaAluno.nome}{lojaAluno.cidade ? `, ${lojaAluno.cidade}` : ""}</p>
      ) : (
        lojas.length > 0 && (
          <form action={definirLoja} className="linha" style={{ marginBottom: 12 }}>
            <select name="loja" aria-label="Loja de referência do aluno" defaultValue="" required>
              <option value="" disabled>
                Loja onde o aluno se avalia
              </option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                  {l.cidade ? ` · ${l.cidade}` : ""}
                </option>
              ))}
            </select>
            <button className="secundario">Registrar loja de referência</button>
          </form>
        )
      )}
      <p className="linha">
        {aluno.consentimento_saude && (
          <Link className="botao secundario" href={`/pro/alunos/${id}/evolucao`}>
            Evolução e antes e depois
          </Link>
        )}
        <Link className="botao secundario" href={`/pro/agenda?aluno=${id}`}>
          Agendar
        </Link>
        {educador && (
          <Link className="botao secundario" href={`/pro/chat/${id}`}>
            Mensagens
          </Link>
        )}
      </p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      {!aluno.consentimento_saude ? (
        <p className="aviso">
          Este aluno não autorizou o tratamento de dados de saúde. Sem isso não é possível avaliar nem prescrever.
        </p>
      ) : (
        <>
          {ciclo && (
            <>
              <CicloAvaliacao ciclo={ciclo} medidas={medidas} visao="pro" alunoId={id} />
              <details className="cartao" id="metas" open={ciclo.metas.length === 0}>
                <summary>
                  <strong>{ciclo.metas.length ? "Editar metas do ciclo" : "Definir metas do ciclo"}</strong>
                </summary>
                {indicadores.length === 0 ? (
                  <p className="suave pequeno">Esta avaliação não tem medidas que possam virar meta (peso, circunferências ou composição corporal).</p>
                ) : (
                  <form action={salvarMetas} className="pilha" style={{ marginTop: 12 }}>
                    <input type="hidden" name="avaliacao" value={ciclo.avaliacao.id} />
                    <p className="suave pequeno" style={{ margin: 0 }}>
                      Até {MAX_METAS} metas ligadas ao que foi medido na avaliação de partida. O aluno vê partida, alvo e prazo, em linguagem neutra. Metas não valem pontos.
                    </p>
                    {Array.from({ length: MAX_METAS }, (_, i) => {
                      const m = ciclo.metas[i];
                      return (
                        <div key={i} className="linha">
                          <select name={`indicador_${i}`} aria-label={`Indicador da meta ${i + 1}`} defaultValue={m?.indicador ?? ""} style={{ flex: 2, minWidth: 220 }}>
                            <option value="">{i === 0 ? "Escolha o indicador" : "Sem meta"}</option>
                            {indicadores.map((ind) => (
                              <option key={ind.codigo} value={ind.codigo}>
                                {ind.rotulo} ({ind.grupo}) · hoje {ind.valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}
                                {ind.unidade ? ` ${ind.unidade}` : ""}
                              </option>
                            ))}
                          </select>
                          <input
                            name={`alvo_${i}`}
                            inputMode="decimal"
                            placeholder="Alvo"
                            aria-label={`Valor-alvo da meta ${i + 1}`}
                            defaultValue={m ? String(m.valor_alvo).replace(".", ",") : ""}
                            style={{ width: 110 }}
                          />
                          <input
                            type="date"
                            name={`prazo_${i}`}
                            aria-label={`Prazo da meta ${i + 1}`}
                            defaultValue={m?.prazo ?? ciclo.proxima_reavaliacao}
                          />
                        </div>
                      );
                    })}
                    <button type="submit">Salvar metas</button>
                  </form>
                )}
              </details>
            </>
          )}
          <h2>Avaliar</h2>
          <div className="cartao linha" style={{ maxWidth: 720, marginBottom: 12 }}>
            <form action={novaAvaliacaoFisica}>
              <button>Nova avaliação física</button>
            </form>
            {((avaliacoes.data ?? []) as Avaliacao[]).some((a) => a.status === "assinada") && (
              <Link className="botao secundario" href={`/pro/alunos/${id}/comparar`}>
                Histórico e comparação
              </Link>
            )}
          </div>
          <p className="suave pequeno">Ou monte uma sessão completa, com anamnese e testes físicos:</p>
          <form action={novaAvaliacao} className="cartao formulario" style={{ maxWidth: 720 }}>
            <label>
              Bateria
              <select name="bateria" defaultValue="">
                <option value="">Sem bateria (escolher testes na sessão)</option>
                {((baterias.data ?? []) as { codigo: string; nome: string }[]).map((b) => (
                  <option key={b.codigo} value={b.codigo}>
                    {b.nome}
                  </option>
                ))}
              </select>
            </label>
            {ultimoEnvio && (
              <label>
                Usar a anamnese respondida
                <select name="envio" defaultValue={ultimoEnvio.id}>
                  <option value="">Nenhuma</option>
                  {((envios.data ?? []) as Envio[])
                    .filter((e) => e.status !== "enviada")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.modelo_nome} · {new Date(e.enviada_em).toLocaleDateString("pt-BR")}
                        {e.parq_algum_sim ? " · PAR-Q com sim" : ""}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="linha">
              <button name="bloco" value="1">Sessão completa</button>
              {TIPOS.map((t) => (
                <button key={t.nome} name="bloco" value={String(t.bloco)} className="secundario">
                  {t.nome}
                </button>
              ))}
              <button name="bloco" value="10" className="secundario">
                Personalizada
              </button>
            </div>
          </form>

          <h2>Avaliação online</h2>
          <form action={pedirOnline} className="linha">
            <input name="instrucoes" placeholder="Instruções para o aluno (opcional)" style={{ flex: 1, minWidth: 240 }} />
            <button className="secundario">Pedir medidas e fotos pelo app</button>
          </form>
          {pedidosOnline.length > 0 && (
            <table>
              <tbody>
                {pedidosOnline.map((o) => (
                  <tr key={o.id}>
                    <td>pedida em {new Date(o.enviada_em).toLocaleDateString("pt-BR")}</td>
                    <td>{o.status}</td>
                    <td>
                      {o.status === "respondida" && (
                        <form action={converterOnline}>
                          <input type="hidden" name="online" value={o.id} />
                          <button>Revisar e converter em avaliação</button>
                        </form>
                      )}
                      {o.avaliacao_id && <Link href={`/pro/avaliacoes/${o.avaliacao_id}`}>Abrir avaliação</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2>Anamneses</h2>
          <form action={enviarAnamnese} className="linha">
            <select name="modelo" aria-label="Modelo de anamnese">
              {((modelos.data ?? []) as { id: string; nome: string }[]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
            <button className="secundario">Enviar para o aluno preencher</button>
          </form>
          <table>
            <tbody>
              {((envios.data ?? []) as Envio[]).map((e) => (
                <tr key={e.id}>
                  <td>
                    {e.modelo_nome}
                    <br />
                    <span className="suave">{new Date(e.enviada_em).toLocaleDateString("pt-BR")}</span>
                  </td>
                  <td>
                    {e.status}
                    {e.parq_algum_sim && <span className="etiqueta aviso"> PAR-Q com sim</span>}
                  </td>
                  <td>
                    {e.status !== "enviada" && <Link href={`/pro/anamneses/${e.id}`}>Revisar</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Avaliações</h2>
          <table>
            <tbody>
              {((avaliacoes.data ?? []) as Avaliacao[]).map((a) => (
                <tr key={a.id}>
                  <td>
                    {new Date(a.realizada_em ?? a.criada_em).toLocaleDateString("pt-BR")} · v{a.versao}
                    <br />
                    <span className="suave">
                      {a.origem}
                      {a.bateria_codigo && ` · ${a.bateria_codigo}`}
                    </span>
                  </td>
                  <td>{a.status}</td>
                  <td>
                    <Link href={`/pro/avaliacoes/${a.id}/etapas`}>{a.status === "rascunho" ? "Continuar em etapas" : "Abrir"}</Link>
                    {" · "}
                    <Link href={`/pro/avaliacoes/${a.id}`}>sessão completa</Link>
                    {a.status === "assinada" && (
                      <>
                        {" · "}
                        <Link href={`/app/avaliacoes/${a.id}`}>Resultado e PDF</Link>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Treinos</h2>
          {!educador && (
            <p className="suave">Prescrever treino é exclusivo de profissional com CREF. Aqui você só acompanha.</p>
          )}
          {educador && (
          <form action={novoPrograma} className="linha">
            <input name="nome" placeholder="Nome do programa" aria-label="Nome do programa" required style={{ flex: 1, minWidth: 200 }} />
            <select name="modelo" aria-label="Começar de um modelo" defaultValue="">
              <option value="">Em branco</option>
              {((modelosTreino.data ?? []) as { id: string; nome: string }[]).map((m) => (
                <option key={m.id} value={m.id}>
                  Modelo: {m.nome}
                </option>
              ))}
            </select>
            <button>Novo programa</button>
          </form>
          )}
          <table>
            <tbody>
              {((programas.data ?? []) as Programa[]).map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.nome}
                    <br />
                    <span className="suave">
                      {p.publicado_em
                        ? `publicado em ${new Date(p.publicado_em).toLocaleDateString("pt-BR")} · ${textoRegistro(p.assinatura_cref)}`
                        : `criado em ${new Date(p.criado_em).toLocaleDateString("pt-BR")}`}
                    </span>
                  </td>
                  <td>{p.status}</td>
                  <td>
                    <Link href={`/pro/programas/${p.id}`}>{p.status === "rascunho" ? "Editar" : "Abrir"}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {((execucoes.data ?? []) as Execucao[]).length > 0 && (
            <>
              <h3>Últimos treinos feitos</h3>
              <table>
                <tbody>
                  {((execucoes.data ?? []) as Execucao[]).map((x) => (
                    <tr key={x.id}>
                      <td>{new Date(x.iniciada_em).toLocaleDateString("pt-BR")}</td>
                      <td>
                        <Link href={`/pro/execucoes/${x.id}`}>{x.treino_nome}</Link>
                      </td>
                      <td>
                        {x.series} séries · {Number(x.volume_kg).toLocaleString("pt-BR")} kg
                        {x.duracao_s != null && ` · ${formatarTempo(x.duracao_s)}`}
                        {!x.concluida_em && <span className="etiqueta"> em andamento</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {educador && (
          <>
          <h2>Nutricionista parceiro</h2>
          <p className="suave">
            O nutricionista só lê avaliações, evolução e treinos assinados, e só depois que o aluno aceitar. O aluno pode revogar quando quiser.
          </p>
          {((nutris.data ?? []) as { id: string; nome: string }[]).length > 0 ? (
            <form action={convidarNutri} className="linha">
              <select name="nutri" aria-label="Nutricionista">
                {((nutris.data ?? []) as { id: string; nome: string }[]).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.nome}
                  </option>
                ))}
              </select>
              <button className="secundario">Sugerir acesso ao aluno</button>
            </form>
          ) : (
            <p className="suave">Nenhum nutricionista parceiro cadastrado pela SHAPE.</p>
          )}
          {((acessosNutri.data ?? []) as { id: string; nutricionista_nome: string; status: string; criado_em: string }[]).length > 0 && (
            <table>
              <tbody>
                {((acessosNutri.data ?? []) as { id: string; nutricionista_nome: string; status: string; criado_em: string }[]).map((a) => (
                  <tr key={a.id}>
                    <td>{a.nutricionista_nome}</td>
                    <td>{a.status}</td>
                    <td>{new Date(a.criado_em).toLocaleDateString("pt-BR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </>
          )}
        </>
      )}
    </main>
  );
}
