import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { saude, usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Acesso {
  id: string;
  nutricionista_nome: string;
  status: string;
  convidado_por_nome: string;
  criado_em: string;
  concedido_em: string | null;
  encerrado_em: string | null;
}

const NOMES: Record<string, string> = { pendente: "aguardando sua resposta", ativo: "com acesso", recusado: "recusado", revogado: "revogado" };

async function conceder(form: FormData) {
  "use server";
  const u = await usuarioAtual();
  const { error } = await (await saude()).rpc("convidar_nutricionista", { p_aluno: u.id, p_nutricionista: String(form.get("nutri")) });
  if (error) redirect(`/app/privacidade/nutricionista?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/privacidade/nutricionista");
}

async function responder(form: FormData) {
  "use server";
  // Sem resposta clara não grava nada: a falta do valor não pode virar recusa.
  const resposta = form.get("aceitar");
  if (resposta !== "sim" && resposta !== "nao") redirect("/app/privacidade/nutricionista?erro=Não foi possível registrar. Tente de novo.");
  const { error } = await (await saude()).rpc("responder_convite_nutricionista", { p_id: String(form.get("convite")), p_aceitar: resposta === "sim" });
  if (error) redirect(`/app/privacidade/nutricionista?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/privacidade/nutricionista");
}

async function revogar(form: FormData) {
  "use server";
  await (await saude()).rpc("revogar_nutricionista", { p_id: String(form.get("id")) });
  revalidatePath("/app/privacidade/nutricionista");
}

export default async function AcessoNutricionista({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const db = await saude();
  const [{ data: acessos }, { data: nutris }] = await Promise.all([db.rpc("acessos_nutricionista"), db.rpc("nutricionistas_parceiros")]);
  const lista = (acessos ?? []) as Acesso[];
  const parceiros = (nutris ?? []) as { id: string; nome: string }[];

  return (
    <main>
      <Link href="/app/privacidade" className="voltar">← Privacidade e consentimentos</Link>
      <h1>Nutricionista parceiro</h1>
      <p>
        Você pode deixar um nutricionista parceiro da SHAPE ver suas avaliações, sua evolução e seus treinos. Ele só lê: não altera nada e não
        prescreve treino. Você pode revogar quando quiser, e todo acesso fica registrado no seu histórico de privacidade.
      </p>
      {erro && <p className="erro" role="alert">{erro}</p>}

      {lista.length > 0 && (
        <table>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id}>
                <td>
                  <strong>{a.nutricionista_nome}</strong>
                  <br />
                  <span className="suave">
                    sugerido por {a.convidado_por_nome} em {new Date(a.criado_em).toLocaleDateString("pt-BR")}
                  </span>
                </td>
                <td>{NOMES[a.status] ?? a.status}</td>
                <td>
                  {a.status === "pendente" && (
                    <form action={responder} className="linha">
                      {/* Nunca name="id" aqui: o React perderia o valor do botão clicado. */}
                      <input type="hidden" name="convite" value={a.id} />
                      <button name="aceitar" value="sim">
                        Permitir
                      </button>
                      <button name="aceitar" value="nao" className="secundario">
                        Recusar
                      </button>
                    </form>
                  )}
                  {a.status === "ativo" && (
                    <form action={revogar}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="secundario">Revogar acesso</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Compartilhar com um nutricionista</h2>
      {parceiros.length === 0 ? (
        <p className="suave">A SHAPE ainda não cadastrou nutricionistas parceiros.</p>
      ) : (
        <form action={conceder} className="linha">
          <select name="nutri" aria-label="Nutricionista">
            {parceiros.map((n) => (
              <option key={n.id} value={n.id}>
                {n.nome}
              </option>
            ))}
          </select>
          <button>Permitir acesso somente leitura</button>
        </form>
      )}
    </main>
  );
}
