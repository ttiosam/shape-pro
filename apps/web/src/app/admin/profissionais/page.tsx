import { core } from "@/lib/dados";
import { definirResponsavelTecnico, definirStatusCref, salvarLimiteAlunos } from "../acoes";

export const dynamic = "force-dynamic";

interface Linha {
  usuario_id: string;
  cref: string;
  cref_uf: string;
  cref_status: string;
  limite_alunos: number;
  responsavel_tecnico: boolean;
  verificado_em: string | null;
  usuario: { nome: string; email: string | null } | null;
}

export default async function Profissionais({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const { data } = await (await core())
    .from("profissional")
    .select("usuario_id, cref, cref_uf, cref_status, limite_alunos, responsavel_tecnico, verificado_em, usuario!profissional_usuario_id_fkey(nome, email)")
    .order("criado_em", { ascending: false });
  const linhas = (data ?? []) as unknown as Linha[];

  return (
    <main>
      <h1>Profissionais</h1>
      <p className="suave">
        Confira o CREF no conselho regional antes de ativar. Só CREF ativo permite avaliar e
        prescrever.
      </p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <table>
        <thead>
          <tr>
            <th>Profissional</th>
            <th>CREF</th>
            <th>Status</th>
            <th>Limite de alunos</th>
            <th>Responsável técnico</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((p) => (
            <tr key={p.usuario_id}>
              <td>
                <strong>{p.usuario?.nome}</strong>
                <br />
                <span className="suave">{p.usuario?.email}</span>
              </td>
              <td>
                {p.cref}/{p.cref_uf}
              </td>
              <td>
                <form action={definirStatusCref} className="linha">
                  <input type="hidden" name="profissional" value={p.usuario_id} />
                  <select name="status" defaultValue={p.cref_status} aria-label="Status do CREF">
                    <option value="pendente">Pendente</option>
                    <option value="ativo">Ativo</option>
                    <option value="suspenso">Suspenso</option>
                  </select>
                  <button className="secundario">Salvar</button>
                </form>
                {p.verificado_em && (
                  <span className="suave">
                    conferido em {new Date(p.verificado_em).toLocaleDateString("pt-BR")}
                  </span>
                )}
              </td>
              <td>
                <form action={salvarLimiteAlunos} className="linha">
                  <input type="hidden" name="profissional" value={p.usuario_id} />
                  <input name="limite" type="number" min={1} defaultValue={p.limite_alunos} style={{ width: 90 }} />
                  <button className="secundario">Salvar</button>
                </form>
              </td>
              <td>
                <form action={definirResponsavelTecnico}>
                  <input type="hidden" name="profissional" value={p.usuario_id} />
                  <input type="hidden" name="valor" value={String(!p.responsavel_tecnico)} />
                  <button className="secundario">
                    {p.responsavel_tecnico ? "Remover RT" : "Tornar RT"}
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
