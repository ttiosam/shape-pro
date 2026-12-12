import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { core, planoAtivo, usuarioAtual } from "@/lib/dados";
import { reais } from "@/lib/pagamentos/gateway";
import { bancoServico, gatewayAtual } from "@/lib/pagamentos/servidor";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  pendente: "aguardando pagamento",
  pago: "pago",
  vencido: "vencido",
  estornado: "estornado",
  cancelado: "cancelado",
  falhou: "falhou",
};
const METODO: Record<string, string> = { pix: "Pix", cartao: "cartão", boleto: "boleto", indefinido: "", manual: "na loja", credito_avaliacao: "crédito" };

interface Pagamento {
  id: string;
  valor_centavos: number;
  credito_aplicado_centavos: number;
  metodo: string;
  status: string;
  vencimento: string | null;
  url_fatura: string | null;
  pago_em: string | null;
  criado_em: string;
}

async function cancelarRenovacao() {
  "use server";
  const u = await usuarioAtual();
  const { data } = await (await core()).rpc("assinatura_recorrente");
  const a = ((data ?? []) as { id: string; gateway: string; gateway_ref: string }[])[0];
  const gateway = gatewayAtual();
  if (!a || !gateway || a.gateway !== gateway.nome) redirect("/app/pagamentos?erro=Nada para cancelar.");
  try {
    await gateway.cancelarAssinatura(a.gateway_ref);
  } catch (e) {
    redirect(`/app/pagamentos?erro=${encodeURIComponent(`Não foi possível cancelar: ${(e as Error).message}`)}`);
  }
  await bancoServico().rpc("registrar_cancelamento_renovacao", { p_assinatura: a.id, p_usuario: u.id });
  revalidatePath("/app/pagamentos");
  redirect("/app/pagamentos?ok=Renovação cancelada. Seu acesso continua até o fim do período pago.");
}

export default async function Pagamentos({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string; retorno?: string }> }) {
  const { erro, ok, retorno } = await searchParams;
  const db = await core();
  const [plano, { data: pagamentos }, { data: credito }] = await Promise.all([
    planoAtivo(),
    db.from("pagamento").select("id, valor_centavos, credito_aplicado_centavos, metodo, status, vencimento, url_fatura, pago_em, criado_em").order("criado_em", { ascending: false }).limit(50),
    db.rpc("credito_disponivel"),
  ]);
  const lista = (pagamentos ?? []) as Pagamento[];
  const fim = plano?.fim ? new Date(plano.fim).toLocaleDateString("pt-BR") : null;

  return (
    <main>
      <h1>Pagamentos</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      {retorno && !plano && <p className="aviso">Assim que o pagamento for confirmado, seu plano é liberado e você recebe um aviso.</p>}

      <section className="cartao" style={{ marginBottom: 16 }}>
        {plano ? (
          <>
            <h2 style={{ marginTop: 0 }}>{plano.plano_nome}</h2>
            <p>
              {plano.periodicidade === "avulsa" ? "Acesso" : plano.renovacao_cancelada_em ? "Renovação cancelada. Acesso" : "Renova automaticamente. Acesso garantido"}{" "}
              até {fim}.
            </p>
            {plano.origem === "gateway" && plano.periodicidade !== "avulsa" && !plano.renovacao_cancelada_em && (
              <form action={cancelarRenovacao}>
                <button className="secundario">Cancelar renovação</button>
              </form>
            )}
            {plano.origem === "manual" && <p className="suave">Plano ativado na loja.</p>}
          </>
        ) : (
          <p>
            Você não tem plano ativo. <Link href="/app/planos">Ver planos</Link>
          </p>
        )}
        {Number(credito ?? 0) > 0 && <p className="aviso">Crédito da avaliação disponível: {reais(Number(credito))}.</p>}
      </section>

      <h2>Cobranças</h2>
      {lista.length === 0 && <p className="suave">Nenhuma cobrança.</p>}
      <table>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id}>
              <td>
                {p.vencimento ? `vence ${new Date(`${p.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}` : new Date(p.criado_em).toLocaleDateString("pt-BR")}
              </td>
              <td>
                {reais(p.valor_centavos)}
                {p.credito_aplicado_centavos > 0 && <span className="suave"> (crédito de {reais(p.credito_aplicado_centavos)})</span>}
              </td>
              <td>
                {STATUS[p.status] ?? p.status}
                {METODO[p.metodo] && p.status === "pago" ? ` · ${METODO[p.metodo]}` : ""}
              </td>
              <td>
                {p.url_fatura && ["pendente", "vencido"].includes(p.status) && (
                  <a className="botao" href={p.url_fatura} target="_blank" rel="noopener noreferrer">
                    Pagar
                  </a>
                )}
                {p.url_fatura && p.status === "pago" && (
                  <a href={p.url_fatura} target="_blank" rel="noopener noreferrer">
                    Comprovante
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
