import Link from "next/link";
import { core } from "@/lib/dados";
import { TIPOS_CONTA, registroDoCadastro, tipoDaConta } from "@/lib/regras";
import { definirResponsavelTecnico, definirStatusCref, salvarLimiteAlunos } from "../acoes";

export const dynamic = "force-dynamic";

interface Linha {
  usuario_id: string;
  conselho: string;
  cref: string | null;
  cref_uf: string | null;
  liberado_motivo: string | null;
  cref_status: string;
  limite_alunos: number;
  responsavel_tecnico: boolean;
  verificado_em: string | null;
  usuario: { nome: string; email: string | null; papel: string } | null;
}

function BotaoStatus({ id, status, rotulo, secundario }: { id: string; status: string; rotulo: string; secundario?: boolean }) {
  return (
    <form action={definirStatusCref}>
      <input type="hidden" name="profissional" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={secundario ? "secundario" : undefined}>{rotulo}</button>
    </form>
  );
}

function Pessoa({ p }: { p: Linha }) {
  const tipo = tipoDaConta("profissional", p);
  return (
    <span className="nome">
      <Link href={`/admin/usuarios/${p.usuario_id}`}>
        <strong>{p.usuario?.nome}</strong>
      </Link>
      <span className="suave pequeno">
        {tipo ? TIPOS_CONTA[tipo].nome : p.conselho}
        {p.conselho !== "LIBERADO_ADMIN" && ` · ${registroDoCadastro(p)}`}
      </span>
      {p.liberado_motivo && <span className="suave pequeno">Motivo: {p.liberado_motivo}</span>}
    </span>
  );
}

export default async function Profissionais({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { erro, ok } = await searchParams;
  const { data } = await (await core())
    .from("profissional")
    .select(
      "usuario_id, conselho, liberado_motivo, cref, cref_uf, cref_status, limite_alunos, responsavel_tecnico, verificado_em, usuario!profissional_usuario_id_fkey(nome, email, papel)",
    )
    .order("criado_em", { ascending: false });
  const linhas = (data ?? []) as unknown as Linha[];
  const pendentes = linhas.filter((p) => p.cref_status === "pendente");
  // Quem voltou a ser aluno (ou outro papel) não aparece como profissional ativo.
  const ativos = linhas.filter((p) => p.cref_status === "ativo" && p.usuario?.papel === "profissional");
  const suspensos = linhas.filter((p) => p.cref_status === "suspenso");

  return (
    <main>
      <div className="cabecalho-pagina">
        <div>
          <h1>Profissionais</h1>
          <p className="suave">
            Qualquer registro ativo (CREF, CRM, CREFITO ou CRN) permite avaliar. Só CREF prescreve treino.
            Para transformar alguém em profissional, abra a pessoa em{" "}
            <Link href="/admin/usuarios">Pessoas e planos</Link>.
          </p>
        </div>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}

      <section className="cartao secao-admin">
        <header>
          <span className="numero-secao" aria-hidden>
            {pendentes.length}
          </span>
          <div>
            <h2>Aguardando conferência</h2>
            <p className="suave">Confira o número no site do conselho regional antes de aprovar.</p>
          </div>
        </header>
        {pendentes.length === 0 ? (
          <p className="suave" style={{ margin: 0 }}>Nenhum pedido no momento.</p>
        ) : (
          <ul className="lista-pessoas">
            {pendentes.map((p) => (
              <li key={p.usuario_id}>
                <div style={{ background: "var(--grad-escuro)" }}>
                  <Pessoa p={p} />
                  <span className="suave pequeno">{p.usuario?.email}</span>
                  <BotaoStatus id={p.usuario_id} status="ativo" rotulo="Aprovar" />
                  <BotaoStatus id={p.usuario_id} status="suspenso" rotulo="Recusar" secundario />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao secao-admin">
        <header>
          <div>
            <h2>Ativos ({ativos.length})</h2>
            <p className="suave">
              Limite de alunos: quantos alunos o profissional pode atender. Responsável técnico (RT): aprova os
              protocolos de avaliação.
            </p>
          </div>
        </header>
        {ativos.length === 0 ? (
          <p className="suave" style={{ margin: 0 }}>Nenhum profissional ativo.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Profissional</th>
                <th>Limite de alunos</th>
                <th>Responsável técnico</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ativos.map((p) => (
                <tr key={p.usuario_id}>
                  <td>
                    <Pessoa p={p} />
                    {p.verificado_em && (
                      <div className="suave pequeno">conferido em {new Date(p.verificado_em).toLocaleDateString("pt-BR")}</div>
                    )}
                  </td>
                  <td>
                    <form action={salvarLimiteAlunos} className="linha">
                      <input type="hidden" name="profissional" value={p.usuario_id} />
                      <input name="limite" type="number" min={1} defaultValue={p.limite_alunos} style={{ width: 90 }} aria-label="Limite de alunos" />
                      <button className="secundario">Salvar</button>
                    </form>
                  </td>
                  <td>
                    {p.conselho === "CREF" ? (
                      <form action={definirResponsavelTecnico} className="linha">
                        <input type="hidden" name="profissional" value={p.usuario_id} />
                        <input type="hidden" name="valor" value={String(!p.responsavel_tecnico)} />
                        {p.responsavel_tecnico && <span className="etiqueta ok">RT</span>}
                        <button className="secundario">{p.responsavel_tecnico ? "Remover RT" : "Tornar RT"}</button>
                      </form>
                    ) : (
                      <span className="suave pequeno">Só CREF</span>
                    )}
                  </td>
                  <td>
                    <BotaoStatus id={p.usuario_id} status="suspenso" rotulo="Suspender" secundario />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {suspensos.length > 0 && (
        <section className="cartao secao-admin">
          <header>
            <div>
              <h2>Suspensos ou recusados ({suspensos.length})</h2>
              <p className="suave">Não avaliam nem prescrevem até serem reativados.</p>
            </div>
          </header>
          <ul className="lista-pessoas">
            {suspensos.map((p) => (
              <li key={p.usuario_id}>
                <div style={{ background: "var(--grad-escuro)", gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <Pessoa p={p} />
                  <BotaoStatus id={p.usuario_id} status="ativo" rotulo="Reativar" secundario />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
