import Link from "next/link";
import { core } from "@/lib/dados";
import { TIPOS_CONTA, registroDoCadastro, tipoDaConta } from "@/lib/regras";

export const dynamic = "force-dynamic";

interface Linha {
  id: string;
  nome: string;
  email: string | null;
  papel: string;
  assinatura: { status: string; fim: string | null; plano: { nome: string } | null }[];
  profissional: { conselho: string; cref: string | null; cref_uf: string | null; cref_status: string } | null;
}

const FILTROS: [string, string, string[] | null][] = [
  ["", "Todos", null],
  ["alunos", "Alunos", ["cliente"]],
  ["profissionais", "Profissionais", ["profissional"]],
  ["equipe", "Equipe e parceiros", ["nutricionista", "medico", "atendente", "admin"]],
];

export default async function Usuarios({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string; q?: string; filtro?: string }>;
}) {
  const { erro, ok, q, filtro = "" } = await searchParams;
  const papeis = FILTROS.find((f) => f[0] === filtro)?.[2] ?? null;
  let consulta = (await core())
    .from("usuario")
    .select(
      "id, nome, email, papel, assinatura!assinatura_usuario_id_fkey(status, fim, plano(nome)), profissional!profissional_usuario_id_fkey(conselho, cref, cref_uf, cref_status)",
    )
    .order("criado_em", { ascending: false })
    .limit(100);
  if (papeis) consulta = consulta.in("papel", papeis);
  const termo = (q ?? "").replace(/[%,()]/g, "").trim();
  if (termo) consulta = consulta.or(`nome.ilike.%${termo}%,email.ilike.%${termo}%`);
  const { data, error } = await consulta;
  const usuarios = (data ?? []) as unknown as Linha[];
  const link = (f: string) => {
    const p = new URLSearchParams();
    if (f) p.set("filtro", f);
    if (termo) p.set("q", termo);
    const s = p.toString();
    return s ? `/admin/usuarios?${s}` : "/admin/usuarios";
  };

  return (
    <main>
      <div className="cabecalho-pagina">
        <div>
          <h1>Pessoas e planos</h1>
          <p className="suave">Toque numa pessoa para mudar o tipo de conta, ativar um plano ou vincular profissionais.</p>
        </div>
      </div>
      {(erro || error) && <p className="erro" role="alert">{erro ?? error?.message}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}

      <form className="linha" method="get" style={{ marginBottom: 12 }}>
        {filtro && <input type="hidden" name="filtro" value={filtro} />}
        <input name="q" defaultValue={termo} placeholder="Buscar por nome ou e-mail" style={{ flex: 1, minWidth: 200 }} />
        <button className="secundario">Buscar</button>
      </form>
      <nav className="filtros" aria-label="Filtrar" style={{ marginBottom: 16 }}>
        {FILTROS.map(([v, nome]) => (
          <Link key={v} href={link(v)} className={`pilula${filtro === v ? " ativa" : ""}`}>
            {nome}
          </Link>
        ))}
      </nav>

      {usuarios.length === 0 ? (
        <p className="suave">Ninguém encontrado.</p>
      ) : (
        <ul className="lista-pessoas">
          {usuarios.map((u) => {
            const ativa = u.assinatura.find((a) => a.status === "ativa");
            const tipo = tipoDaConta(u.papel, u.profissional);
            const pendente = u.profissional?.cref_status === "pendente";
            return (
              <li key={u.id}>
                <Link href={`/admin/usuarios/${u.id}`}>
                  <span className="nome">
                    <strong>{u.nome}</strong>
                    <span className="suave pequeno">{u.email}</span>
                  </span>
                  <span>
                    {tipo ? TIPOS_CONTA[tipo].nome : u.papel}
                    {u.papel === "profissional" && u.profissional && u.profissional.conselho !== "LIBERADO_ADMIN" && (
                      <span className="suave pequeno"> · {registroDoCadastro(u.profissional)}</span>
                    )}
                    {pendente && (
                      <>
                        {" "}
                        <span className="etiqueta alerta">registro a conferir</span>
                      </>
                    )}
                    {u.profissional?.cref_status === "suspenso" && u.papel === "profissional" && (
                      <>
                        {" "}
                        <span className="etiqueta ruim">suspenso</span>
                      </>
                    )}
                  </span>
                  <span>
                    {ativa ? (
                      <>
                        {ativa.plano?.nome}
                        {ativa.fim && <span className="suave pequeno"> · até {new Date(ativa.fim).toLocaleDateString("pt-BR")}</span>}
                      </>
                    ) : (
                      <span className="suave">Sem plano</span>
                    )}
                  </span>
                  <span className="seta">Gerenciar →</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
