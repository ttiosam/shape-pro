import { core } from "@/lib/dados";
import { NOMES_PAPEL, registroDoCadastro } from "@/lib/regras";
import {
  ativarAssinatura,
  cancelarAssinatura,
  definirPapel,
  liberarAcessoProfissional,
  vincularAluno,
} from "../acoes";

export const dynamic = "force-dynamic";

interface Linha {
  id: string;
  nome: string;
  email: string | null;
  papel: string;
  assinatura: { id: string; status: string; fim: string | null; origem: string; plano: { nome: string } | null }[];
}

export default async function Usuarios({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; q?: string }>;
}) {
  const { erro, q } = await searchParams;
  const db = await core();
  let consulta = db
    .from("usuario")
    .select("id, nome, email, papel, assinatura!assinatura_usuario_id_fkey(id, status, fim, origem, plano(nome))")
    .order("criado_em", { ascending: false })
    .limit(100);
  if (q) consulta = consulta.or(`nome.ilike.%${q.replace(/[%,()]/g, "")}%,email.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const { data } = await consulta;
  const usuarios = (data ?? []) as unknown as Linha[];

  const { data: profs } = await db
    .from("profissional")
    .select("usuario_id, conselho, cref, cref_uf, usuario!profissional_usuario_id_fkey(nome)")
    .eq("cref_status", "ativo");
  const profissionais = (profs ?? []) as unknown as {
    usuario_id: string;
    conselho: string;
    cref: string | null;
    cref_uf: string | null;
    usuario: { nome: string } | null;
  }[];

  const ativos = new Set(profissionais.map((p) => p.usuario_id));

  return (
    <main>
      <h1>Usuários e assinaturas</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <form className="linha" method="get">
        <input name="q" defaultValue={q} placeholder="Buscar por nome ou e-mail" />
        <button className="secundario">Buscar</button>
      </form>
      <table>
        <thead>
          <tr>
            <th>Pessoa</th>
            <th>Papel</th>
            <th>Assinatura ativa</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {usuarios.map((u) => {
            const ativa = u.assinatura.find((a) => a.status === "ativa");
            return (
              <tr key={u.id}>
                <td>
                  <strong>{u.nome}</strong>
                  <br />
                  <span className="suave">{u.email}</span>
                </td>
                <td>
                  <form action={definirPapel} className="linha">
                    <input type="hidden" name="usuario" value={u.id} />
                    <select name="papel" defaultValue={u.papel} aria-label="Papel">
                      {Object.entries(NOMES_PAPEL).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <button className="secundario">Salvar</button>
                  </form>
                </td>
                <td>
                  {ativa ? (
                    <>
                      {ativa.plano?.nome}{" "}
                      <span className="etiqueta">{ativa.origem}</span>
                      {ativa.fim && (
                        <div className="suave">até {new Date(ativa.fim).toLocaleDateString("pt-BR")}</div>
                      )}
                      <form action={cancelarAssinatura}>
                        <input type="hidden" name="assinatura" value={ativa.id} />
                        <button className="secundario">Cancelar</button>
                      </form>
                    </>
                  ) : (
                    <span className="suave">Nenhuma</span>
                  )}
                </td>
                <td>
                  <form action={ativarAssinatura} className="linha">
                    <input type="hidden" name="usuario" value={u.id} />
                    <select name="plano" aria-label="Plano" defaultValue="evolucao">
                      <option value="avulsa">Avaliação avulsa</option>
                      <option value="evolucao">Evolução</option>
                      <option value="performance">Performance</option>
                    </select>
                    <select name="periodicidade" aria-label="Periodicidade" defaultValue="mensal">
                      <option value="avulsa">Avulsa (30 dias)</option>
                      <option value="mensal">Mensal</option>
                      <option value="anual">Anual</option>
                    </select>
                    <input name="observacao" placeholder="Observação (ex.: pago no Pix da loja)" />
                    <button>Ativar manualmente</button>
                  </form>
                  {u.papel === "cliente" && profissionais.length > 0 && (
                    <form action={vincularAluno} className="linha">
                      <input type="hidden" name="aluno" value={u.id} />
                      <select name="profissional" aria-label="Profissional">
                        {profissionais.map((p) => (
                          <option key={p.usuario_id} value={p.usuario_id}>
                            {p.usuario?.nome} · {registroDoCadastro(p)}
                          </option>
                        ))}
                      </select>
                      <button className="secundario">Vincular ao profissional</button>
                    </form>
                  )}
                  {(u.papel === "cliente" || u.papel === "profissional") && !ativos.has(u.id) && (
                    <form action={liberarAcessoProfissional} className="linha">
                      <input type="hidden" name="usuario" value={u.id} />
                      <input name="motivo" required minLength={3} placeholder="Motivo (ex.: fisiologista da loja)" />
                      <button className="secundario">Liberar acesso de profissional</button>
                    </form>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
