import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import CodigoQR from "@/components/CodigoQR";
import { engajamento, exigirPapel, loja, planoAtivo } from "@/lib/dados";
import { descreverBeneficio, type TipoRecompensa } from "@/lib/gamificacao";

export const dynamic = "force-dynamic";

interface Recompensa {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: TipoRecompensa;
  valor: number | null;
  custo_coins: number;
  estoque: number | null;
  validade_cupom_dias: number;
  loja_id: string | null;
}
interface Cupom {
  id: string;
  codigo: string;
  status: "ativo" | "usado" | "expirado" | "cancelado";
  valido_ate: string;
  usado_em: string | null;
  coins: number;
  recompensa: { nome: string; tipo: TipoRecompensa; valor: number | null } | null;
}

const voltar = (q: string): never => redirect(`/app/loja?${q}`);

async function resgatar(form: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { data, error } = await (await loja()).rpc("resgatar", { p_recompensa: String(form.get("recompensa")) });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/loja");
  voltar(`ok=${encodeURIComponent(`Cupom ${data as string} gerado. Mostre o QR no caixa.`)}`);
}

async function cancelar(form: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await loja()).rpc("cancelar_cupom", { p_cupom: String(form.get("cupom")) });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/loja");
  voltar("ok=Cupom cancelado e coins devolvidos.");
}

const STATUS: Record<Cupom["status"], string> = { ativo: "Válido", usado: "Usado", expirado: "Vencido", cancelado: "Cancelado" };

export default async function Loja({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  await exigirPapel("cliente");
  const db = await loja();
  const [plano, { data: saldo }, { data: recompensas }, { data: cupons }, { data: cartao }] = await Promise.all([
    planoAtivo(),
    (await engajamento()).rpc("saldo_coins"),
    db.from("recompensa").select("*").eq("ativa", true).order("custo_coins"),
    db.from("cupom").select("id, codigo, status, valido_ate, usado_em, coins, recompensa(nome, tipo, valor)").order("criado_em", { ascending: false }).limit(30),
    db.rpc("meu_cartao_membro"),
  ]);
  const s = (saldo as number | null) ?? 0;
  const lista = ((cupons ?? []) as unknown as Cupom[]).map((c) =>
    c.status === "ativo" && new Date(c.valido_ate) < new Date() ? { ...c, status: "expirado" as const } : c,
  );
  const ativos = lista.filter((c) => c.status === "ativo");

  return (
    <main>
      <p>
        <Link href="/app">← Minha área</Link> · <Link href="/app/conquistas">Conquistas e extrato</Link>
      </p>
      <h1>Loja de recompensas</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      <p>
        Saldo: <strong>{s.toLocaleString("pt-BR")} Shape Coins</strong>
      </p>
      {!plano && (
        <p className="aviso">
          Resgates exigem um plano ativo. Seus coins continuam guardados até vencerem. <Link href="/app/planos">Ver planos</Link>
        </p>
      )}

      <section className="cartao">
        <h2>Cartão de membro</h2>
        {plano && Number(plano.desconto_membro_pct) > 0 ? (
          <p>
            {plano.plano_nome}: {Number(plano.desconto_membro_pct)}% de desconto nos produtos da loja SHAPE. Mostre este código no caixa.
          </p>
        ) : (
          <p className="suave">Com um plano ativo, este código dá o preço de membro no caixa.</p>
        )}
        <CodigoQR codigo={cartao as string} rotulo="Cartão de membro" />
      </section>

      {ativos.length > 0 && (
        <>
          <h2>Cupons para usar</h2>
          <div className="grade">
            {ativos.map((c) => (
              <section key={c.id} className="cartao">
                <h3>{c.recompensa?.nome}</h3>
                <p className="suave">Válido até {new Date(c.valido_ate).toLocaleDateString("pt-BR")}. Uso único.</p>
                <CodigoQR codigo={c.codigo} rotulo="Cupom" />
                <form action={cancelar}>
                  <input type="hidden" name="cupom" value={c.id} />
                  <button className="secundario">Cancelar e devolver {c.coins} coins</button>
                </form>
              </section>
            ))}
          </div>
        </>
      )}

      <h2>Recompensas</h2>
      {(recompensas ?? []).length === 0 && <p className="suave">Nenhuma recompensa disponível agora.</p>}
      <div className="grade">
        {((recompensas ?? []) as Recompensa[]).map((r) => {
          const esgotada = r.estoque !== null && r.estoque <= 0;
          const pode = !!plano && s >= r.custo_coins && !esgotada;
          return (
            <section key={r.id} className="cartao">
              <h3>{r.nome}</h3>
              <p>{descreverBeneficio(r.tipo, r.valor)}</p>
              {r.descricao && <p className="suave">{r.descricao}</p>}
              <p>
                <strong>{r.custo_coins} coins</strong>
                <span className="suave">
                  {" "}
                  · cupom vale {r.validade_cupom_dias} dias{r.estoque !== null && ` · ${r.estoque} disponíveis`}
                </span>
              </p>
              <form action={resgatar}>
                <input type="hidden" name="recompensa" value={r.id} />
                <button disabled={!pode}>{esgotada ? "Esgotada" : s < r.custo_coins ? `Faltam ${r.custo_coins - s} coins` : "Resgatar"}</button>
              </form>
            </section>
          );
        })}
      </div>

      {lista.some((c) => c.status !== "ativo") && (
        <>
          <h2>Histórico de cupons</h2>
          <table>
            <tbody>
              {lista
                .filter((c) => c.status !== "ativo")
                .map((c) => (
                  <tr key={c.id}>
                    <td>{c.recompensa?.nome}</td>
                    <td>{STATUS[c.status]}</td>
                    <td>{c.usado_em ? new Date(c.usado_em).toLocaleDateString("pt-BR") : ""}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
