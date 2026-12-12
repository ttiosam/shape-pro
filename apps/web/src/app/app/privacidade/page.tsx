import Link from "next/link";
import { revalidatePath } from "next/cache";
import { core, documentosVigentes, usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

const REVOGAVEIS = ["consentimento_saude", "consentimento_fotos", "marketing"] as const;

async function revogar(form: FormData) {
  "use server";
  const tipo = String(form.get("tipo"));
  if (!(REVOGAVEIS as readonly string[]).includes(tipo)) return;
  await (await core()).rpc("revogar_consentimento", { p_tipo: tipo });
  revalidatePath("/app/privacidade");
}

async function aceitar(form: FormData) {
  "use server";
  await (await core()).rpc("aceitar_documento", { p_documento: String(form.get("documento")) });
  revalidatePath("/app/privacidade");
}

interface Registro {
  tipo: string;
  versao: string;
  registrado_em: string;
  revogado_em: string | null;
}

export default async function Privacidade() {
  await usuarioAtual();
  const { data } = await (await core())
    .from("consentimento")
    .select("tipo, versao, registrado_em, revogado_em")
    .order("registrado_em", { ascending: false });
  const registros = (data ?? []) as Registro[];
  const docs = await documentosVigentes();
  const ativo = (tipo: string) => registros.some((r) => r.tipo === tipo && !r.revogado_em);

  return (
    <main>
      <h1>Privacidade e consentimentos</h1>
      <p className="suave">
        Seus dados de saúde ficam separados dos dados da loja e nunca são usados para ofertas.
      </p>

      <h2>Autorizações</h2>
      <table>
        <tbody>
          {docs
            .filter((d) => (REVOGAVEIS as readonly string[]).includes(d.tipo))
            .map((d) => (
              <tr key={d.id}>
                <td>
                  <strong>{d.titulo}</strong>
                  <br />
                  <span className="suave">Versão {d.versao}</span>
                </td>
                <td>{ativo(d.tipo) ? "Autorizado" : "Não autorizado"}</td>
                <td>
                  {ativo(d.tipo) ? (
                    <form action={revogar}>
                      <input type="hidden" name="tipo" value={d.tipo} />
                      <button className="secundario">Revogar</button>
                    </form>
                  ) : (
                    <form action={aceitar}>
                      <input type="hidden" name="documento" value={d.id} />
                      <button className="secundario">Autorizar</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {!ativo("consentimento_saude") && (
        <p className="aviso">
          Sem o consentimento de dados de saúde, o profissional não consegue registrar avaliações
          nem prescrever treinos para você.
        </p>
      )}

      <h2>Nutricionista parceiro</h2>
      <p>
        <Link href="/app/privacidade/nutricionista">Ver e controlar quem tem acesso aos seus dados</Link>
      </p>

      <h2>Histórico de aceites</h2>
      <table>
        <thead>
          <tr>
            <th>Documento</th>
            <th>Versão</th>
            <th>Aceito em</th>
            <th>Revogado em</th>
          </tr>
        </thead>
        <tbody>
          {registros.map((r, i) => (
            <tr key={i}>
              <td>{r.tipo}</td>
              <td>{r.versao}</td>
              <td>{new Date(r.registrado_em).toLocaleString("pt-BR")}</td>
              <td>{r.revogado_em ? new Date(r.revogado_em).toLocaleString("pt-BR") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="suave">
        Exportar ou excluir seus dados: disponível na etapa 9. Até lá, peça pela loja.
      </p>
    </main>
  );
}
