import Link from "next/link";
import { notFound } from "next/navigation";
import { core, planosAtivos } from "@/lib/dados";
import { reais } from "@/lib/pagamentos/gateway";
import { TIPOS_CONTA, opcoesAtivacao, registroDoCadastro, tipoDaConta } from "@/lib/regras";
import { ativarAssinatura, cancelarAssinatura, encerrarAvaliador, excluirContaSemMovimento, vincularAluno } from "../../acoes";
import { FormTipoConta } from "./FormTipoConta";
import { LinkSenha } from "./LinkSenha";

export const dynamic = "force-dynamic";

interface Prof {
  usuario_id: string;
  conselho: string;
  cref: string | null;
  cref_uf: string | null;
  cref_status: string;
  liberado_motivo: string | null;
}

const STATUS_REGISTRO: Record<string, [string, string]> = {
  ativo: ["Registro ativo", "ok"],
  pendente: ["Aguardando conferência", "alerta"],
  suspenso: ["Suspenso", "ruim"],
};

const data = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR") : "");

function Secao({ n, titulo, sub, children }: { n: number; titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="cartao secao-admin">
      <header>
        <span className="numero-secao" aria-hidden>
          {n}
        </span>
        <div>
          <h2>{titulo}</h2>
          {sub && <p className="suave">{sub}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

export default async function Pessoa({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { erro, ok } = await searchParams;
  const voltar = `/admin/usuarios/${id}`;
  const db = await core();

  const { data: u } = await db.from("usuario").select("id, nome, email, telefone, papel, criado_em").eq("id", id).maybeSingle();
  if (!u) notFound();
  const [{ data: profRow }, { data: assin }, planos, { data: ativosRows }, { data: principal }, { data: avaliadores }, { data: movimentoRow, error: erroMovimento }] =
    await Promise.all([
      db.from("profissional").select("usuario_id, conselho, cref, cref_uf, cref_status, liberado_motivo").eq("usuario_id", id).maybeSingle(),
      db
        .from("assinatura")
        .select("id, status, inicio, fim, origem, periodicidade, observacao, plano(nome)")
        .eq("usuario_id", id)
        .order("inicio", { ascending: false })
        .limit(5),
      planosAtivos(),
      db
        .from("profissional")
        .select("usuario_id, conselho, cref, cref_uf, cref_status, liberado_motivo, usuario!profissional_usuario_id_fkey(nome, papel)")
        .eq("cref_status", "ativo"),
      db.from("vinculo_aluno_profissional").select("profissional_id, inicio").eq("aluno_id", id).is("fim", null).maybeSingle(),
      db.from("vinculo_avaliador").select("profissional_id, inicio").eq("aluno_id", id).is("fim", null),
      db.rpc("movimento_da_conta", { p_usuario: id }),
    ]);

  const prof = profRow as Prof | null;
  const tipo = tipoDaConta(u.papel, prof);
  const assinaturas = (assin ?? []) as unknown as {
    id: string; status: string; inicio: string; fim: string | null; origem: string; periodicidade: string; observacao: string | null;
    plano: { nome: string } | null;
  }[];
  const ativa = assinaturas.find((a) => a.status === "ativa");
  const profissionais = ((ativosRows ?? []) as unknown as (Prof & { usuario: { nome: string; papel: string } | null })[]).filter(
    (p) => p.usuario?.papel === "profissional" && p.usuario_id !== id,
  );
  const nomeProf = (pid: string) => {
    const p = profissionais.find((x) => x.usuario_id === pid);
    return p ? `${p.usuario?.nome} · ${registroDoCadastro(p)}` : "Profissional sem registro ativo";
  };
  const avals = (avaliadores ?? []) as { profissional_id: string; inicio: string }[];
  const educadores = profissionais.filter((p) => p.conselho === "CREF");
  const outros = profissionais.filter((p) => p.conselho !== "CREF" && !avals.some((a) => a.profissional_id === p.usuario_id));
  const ehAluno = u.papel === "cliente";
  const movimento = (movimentoRow ?? []) as string[];
  const statusReg = prof && u.papel === "profissional" ? STATUS_REGISTRO[prof.cref_status] : null;

  return (
    <main>
      <Link href="/admin/usuarios" className="voltar">
        ← Pessoas e planos
      </Link>
      <div className="cabecalho-pagina">
        <div>
          <h1>{u.nome}</h1>
          <p className="suave">
            {u.email} · conta criada em {data(u.criado_em)}
          </p>
        </div>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}

      <Secao n={1} titulo="Tipo de conta" sub="Define o que a pessoa vê e pode fazer no app.">
        <div className="estado-atual">
          <span className="suave">Hoje:</span>
          <strong>{tipo ? TIPOS_CONTA[tipo].nome : u.papel}</strong>
          {prof && u.papel === "profissional" && <span>{registroDoCadastro(prof)}</span>}
          {statusReg && <span className={`etiqueta ${statusReg[1]}`}>{statusReg[0]}</span>}
          {prof?.liberado_motivo && u.papel === "profissional" && <span className="suave">Motivo: {prof.liberado_motivo}</span>}
        </div>
        {prof && prof.cref_status === "pendente" && (
          <p className="aviso" style={{ margin: 0 }}>
            Esta pessoa pediu cadastro como {registroDoCadastro(prof)}. Confira o registro e salve abaixo para liberar.
          </p>
        )}
        <FormTipoConta
          usuario={id}
          atual={tipo}
          sugerido={prof?.cref_status === "pendente" ? tipoDaConta("profissional", prof) : null}
          conselhoRegistro={prof?.conselho ?? null}
          registro={prof?.cref ?? null}
          uf={prof?.cref_uf ?? null}
          motivo={prof?.liberado_motivo ?? null}
          voltar={voltar}
        />
      </Secao>

      <Secao n={2} titulo="Plano" sub="Ative manualmente quando o pagamento for feito fora do app (Pix, cartão na loja, cortesia).">
        <div className="estado-atual">
          <span className="suave">Hoje:</span>
          {ativa ? (
            <>
              <strong>{ativa.plano?.nome}</strong>
              <span className="etiqueta">{ativa.periodicidade}</span>
              <span className="etiqueta">{ativa.origem === "manual" ? "ativado pelo admin" : ativa.origem}</span>
              {ativa.fim && <span className="suave">válido até {data(ativa.fim)}</span>}
            </>
          ) : (
            <strong>Sem plano ativo</strong>
          )}
        </div>
        <form action={ativarAssinatura} className="campos">
          <input type="hidden" name="usuario" value={id} />
          <input type="hidden" name="voltar" value={voltar} />
          <label>
            {ativa ? "Trocar para" : "Plano"}
            <select name="opcao" required defaultValue="">
              <option value="" disabled>
                Escolha o plano
              </option>
              {opcoesAtivacao(planos).map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo} · {reais(o.centavos)}
                  {o.periodicidade === "anual" ? "/mês" : o.periodicidade === "mensal" ? "/mês" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Observação (opcional)
            <input name="observacao" placeholder="Ex.: pago no Pix da loja" />
          </label>
          <div>
            <button>{ativa ? "Trocar plano" : "Ativar plano"}</button>
          </div>
        </form>
        {ativa && (
          <p className="suave pequeno" style={{ margin: 0 }}>
            Ao trocar, o plano atual é encerrado hoje e o novo começa agora.
          </p>
        )}
        {ativa && (
          <form action={cancelarAssinatura} className="acoes-form">
            <input type="hidden" name="assinatura" value={ativa.id} />
            <input type="hidden" name="voltar" value={voltar} />
            <button className="secundario">Cancelar plano atual</button>
          </form>
        )}
        {assinaturas.length > (ativa ? 1 : 0) && (
          <details>
            <summary className="suave">Histórico de planos</summary>
            <ul className="pequeno">
              {assinaturas
                .filter((a) => a !== ativa)
                .map((a) => (
                  <li key={a.id}>
                    {a.plano?.nome} ({a.periodicidade}) · {a.status} · {data(a.inicio)}
                    {a.fim && ` a ${data(a.fim)}`}
                    {a.observacao && <span className="suave"> · {a.observacao}</span>}
                  </li>
                ))}
            </ul>
          </details>
        )}
      </Secao>

      {ehAluno && (
        <Secao n={3} titulo="Profissionais do aluno" sub="O educador físico prescreve o treino. Médicos, fisioterapeutas e nutricionistas entram como avaliadores.">
          <div className="estado-atual">
            <span className="suave">Educador físico:</span>
            <strong>{principal ? nomeProf(principal.profissional_id) : "Nenhum"}</strong>
          </div>
          {educadores.length > 0 ? (
            <form action={vincularAluno} className="campos">
              <input type="hidden" name="aluno" value={id} />
              <input type="hidden" name="voltar" value={voltar} />
              <label>
                {principal ? "Trocar educador físico" : "Escolher educador físico"}
                <select name="profissional" required defaultValue="">
                  <option value="" disabled>
                    Escolha
                  </option>
                  {educadores
                    .filter((p) => p.usuario_id !== principal?.profissional_id)
                    .map((p) => (
                      <option key={p.usuario_id} value={p.usuario_id}>
                        {p.usuario?.nome} · {registroDoCadastro(p)}
                      </option>
                    ))}
                </select>
              </label>
              <div>
                <button className="secundario">Salvar educador físico</button>
              </div>
            </form>
          ) : (
            <p className="suave">Nenhum educador físico com CREF ativo ainda.</p>
          )}

          <div className="estado-atual">
            <span className="suave">Avaliadores:</span>
            {avals.length === 0 && <strong>Nenhum</strong>}
            {avals.map((a) => (
              <form key={a.profissional_id} action={encerrarAvaliador} className="linha">
                <input type="hidden" name="aluno" value={id} />
                <input type="hidden" name="profissional" value={a.profissional_id} />
                <input type="hidden" name="voltar" value={voltar} />
                <strong>{nomeProf(a.profissional_id)}</strong>
                <button className="secundario" style={{ minHeight: 32, padding: "4px 12px" }} aria-label={`Remover ${nomeProf(a.profissional_id)}`}>
                  Remover
                </button>
              </form>
            ))}
          </div>
          {outros.length > 0 && (
            <form action={vincularAluno} className="campos">
              <input type="hidden" name="aluno" value={id} />
              <input type="hidden" name="voltar" value={voltar} />
              <label>
                Adicionar avaliador
                <select name="profissional" required defaultValue="">
                  <option value="" disabled>
                    Escolha
                  </option>
                  {outros.map((p) => (
                    <option key={p.usuario_id} value={p.usuario_id}>
                      {p.usuario?.nome} · {registroDoCadastro(p)}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button className="secundario">Adicionar</button>
              </div>
            </form>
          )}
        </Secao>
      )}

      {u.papel !== "admin" && (
        <Secao n={ehAluno ? 4 : 3} titulo="Acesso à conta" sub="Para quem esqueceu a senha ou precisa recomeçar o cadastro.">
          <div>
            <strong>Esqueceu a senha</strong>
            <p className="suave" style={{ margin: "4px 0 0" }}>
              Gere um link e mande para a pessoa. Ela mesma cria a senha nova, e o cadastro continua como está.
            </p>
          </div>
          <LinkSenha usuario={id} nome={u.nome} telefone={u.telefone} />

          <details>
            <summary className="suave">Excluir esta conta</summary>
            {erroMovimento ? (
              <p className="erro" role="alert">Não foi possível conferir o movimento da conta: {erroMovimento.message}</p>
            ) : movimento.length > 0 ? (
              <p className="aviso">
                Não dá para excluir por aqui: a conta já tem movimento ({movimento.join(", ")}). Se a pessoa quiser sair, ela pede a
                exclusão em Privacidade, no app, e você conclui em <Link href="/admin/lgpd">LGPD</Link>.
              </p>
            ) : (
              <form action={excluirContaSemMovimento} className="opcoes-tipo" style={{ marginTop: 12 }}>
                <input type="hidden" name="usuario" value={id} />
                <input type="hidden" name="voltar" value={voltar} />
                <p className="suave" style={{ margin: 0 }}>
                  Esta conta ainda não tem movimento. Ao excluir, o cadastro e o login são apagados e o e-mail fica livre para um novo cadastro.
                </p>
                <label className="check">
                  <input type="checkbox" name="confirmo" required /> Confirmo a exclusão de {u.nome}. Não pode ser desfeita.
                </label>
                <div className="acoes-form">
                  <button className="secundario">Excluir conta</button>
                </div>
              </form>
            )}
          </details>
        </Secao>
      )}
    </main>
  );
}
