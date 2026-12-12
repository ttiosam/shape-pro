import { core } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Linha {
  origem: "sistema" | "saude";
  criado_em: string;
  ator_id: string | null;
  ator: string | null;
  acao: string;
  alvo_tipo: string;
  alvo_id: string | null;
  alvo: string | null;
  detalhes: Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dia = (d: Date) => d.toISOString().slice(0, 10);

export default async function Auditoria({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string; acao?: string; usuario?: string; email?: string }>;
}) {
  const sp = await searchParams;
  const db = await core();
  const hoje = new Date();
  const de = sp.de || dia(new Date(hoje.getTime() - 30 * 86_400_000));
  const ate = sp.ate || dia(hoje);

  let usuario = sp.usuario && UUID.test(sp.usuario) ? sp.usuario : null;
  let aviso: string | null = null;
  if (!usuario && sp.email) {
    const { data } = await db.from("usuario").select("id").eq("email", sp.email.trim().toLowerCase()).maybeSingle();
    if (data) usuario = (data as { id: string }).id;
    else aviso = "Nenhuma conta com esse e-mail.";
  }

  const [{ data, error }, { data: acoes }] = await Promise.all([
    db.rpc("auditoria", {
      p_de: `${de}T00:00:00-03:00`,
      p_ate: `${ate}T23:59:59-03:00`,
      p_acao: sp.acao || null,
      p_usuario: usuario,
      p_limite: 500,
    }),
    db.rpc("acoes_auditadas"),
  ]);
  const linhas = (data ?? []) as Linha[];

  return (
    <main>
      <h1>Log de auditoria</h1>
      <p className="suave">
        Ações administrativas e cada acesso a dados de saúde (quem, de quem, quando). Os registros não podem ser alterados nem apagados pelo
        app.
      </p>
      <form method="get" className="cartao linha" style={{ alignItems: "flex-end" }}>
        <label>
          De
          <input type="date" name="de" defaultValue={de} />
        </label>
        <label>
          Até
          <input type="date" name="ate" defaultValue={ate} />
        </label>
        <label>
          Ação
          <select name="acao" defaultValue={sp.acao ?? ""}>
            <option value="">Todas</option>
            {((acoes ?? []) as { acao: string }[]).map((a) => (
              <option key={a.acao} value={a.acao}>
                {a.acao}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pessoa (e-mail)
          <input type="email" name="email" defaultValue={sp.email ?? ""} />
        </label>
        <button>Filtrar</button>
      </form>
      {aviso && <p className="aviso">{aviso}</p>}
      {error && <p className="erro">{error.message}</p>}
      <p className="suave">
        {linhas.length} registro(s){linhas.length === 500 && ", mostrando os 500 mais recentes; refine o filtro"}.
      </p>
      <table>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Quem</th>
            <th>Ação</th>
            <th>Sobre</th>
            <th>Detalhes</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>
              <td>{new Date(l.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
              <td>
                {l.ator_id ? (
                  <a href={`?de=${de}&ate=${ate}&usuario=${l.ator_id}`}>{l.ator ?? "conta removida"}</a>
                ) : (
                  "Sistema"
                )}
              </td>
              <td>
                {l.origem === "saude" && <span className="etiqueta">saúde</span>} {l.acao}
              </td>
              <td>
                {l.alvo_tipo}
                {l.alvo && (
                  <>
                    : <a href={`?de=${de}&ate=${ate}&usuario=${l.alvo_id}`}>{l.alvo}</a>
                  </>
                )}
              </td>
              <td>
                <code style={{ fontSize: "0.8em", wordBreak: "break-all" }}>{JSON.stringify(l.detalhes)}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
