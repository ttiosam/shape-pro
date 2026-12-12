import Link from "next/link";
import { core, planoAtivo, type Plano } from "@/lib/dados";
import { comparacaoAnual, reais } from "@/lib/pagamentos/gateway";
import { iniciarCheckout } from "./acoes";

export const dynamic = "force-dynamic";

export default async function Planos({ searchParams }: { searchParams: Promise<{ erro?: string; plano?: string }> }) {
  const { erro, plano: escolhido } = await searchParams;
  const db = await core();
  const [{ data }, atual, { data: credito }] = await Promise.all([
    db.from("plano").select("*").eq("ativo", true).order("ordem"),
    planoAtivo(),
    db.rpc("credito_disponivel"),
  ]);
  const planos = (data ?? []) as Plano[];
  const cmp = comparacaoAnual(planos);
  const creditoCentavos = Number(credito ?? 0);
  const assinante = atual && atual.periodicidade !== "avulsa" && !atual.renovacao_cancelada_em;

  return (
    <main>
      <h1>Planos</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {assinante && (
        <p className="aviso">
          Você já assina o {atual.plano_nome}. Para trocar, cancele a renovação em <Link href="/app/pagamentos">Pagamentos</Link>.
        </p>
      )}
      {creditoCentavos > 0 && (
        <p className="aviso">
          Você tem {reais(creditoCentavos)} de crédito da avaliação avulsa. Ele é descontado das primeiras cobranças se você assinar até o fim do
          prazo.
        </p>
      )}

      <div className="grade">
        {planos.map((p) => (
          <section key={p.id} className="cartao" style={escolhido === p.codigo ? { borderColor: "var(--cor-destaque)" } : undefined}>
            <h2 style={{ marginTop: 0 }}>{p.nome}</h2>
            <p>{p.descricao}</p>
            <ul>
              {p.preco_avulso_centavos != null && <li>{reais(p.preco_avulso_centavos)} por avaliação</li>}
              {p.preco_mensal_centavos != null && <li>{reais(p.preco_mensal_centavos)} por mês no mensal</li>}
              {p.preco_anual_mensal_centavos != null && (
                <li>
                  {reais(p.preco_anual_mensal_centavos * 12)} por ano no anual (equivale a {reais(p.preco_anual_mensal_centavos)} por mês)
                </li>
              )}
              {p.desconto_membro_pct > 0 && <li>{Number(p.desconto_membro_pct)}% de desconto de membro na loja</li>}
            </ul>
            {!assinante && (
              <form action={iniciarCheckout} className="formulario">
                <input type="hidden" name="plano" value={p.codigo} />
                {p.preco_avulso_centavos != null ? (
                  <input type="hidden" name="periodicidade" value="avulsa" />
                ) : (
                  <label>
                    Modalidade
                    <select name="periodicidade" defaultValue={p.preco_anual_mensal_centavos != null ? "anual" : "mensal"}>
                      {p.preco_mensal_centavos != null && <option value="mensal">Mensal: {reais(p.preco_mensal_centavos)} por mês</option>}
                      {p.preco_anual_mensal_centavos != null && (
                        <option value="anual">Anual: {reais(p.preco_anual_mensal_centavos * 12)} por ano</option>
                      )}
                    </select>
                  </label>
                )}
                <label>
                  Forma de pagamento
                  <select name="forma" defaultValue="pix">
                    <option value="pix">Pix{p.preco_avulso_centavos == null ? " (com Pix Automático, se o seu banco oferecer)" : ""}</option>
                    <option value="cartao">Cartão de crédito{p.preco_avulso_centavos == null ? " (cobrança automática)" : ""}</option>
                    <option value="boleto">Boleto</option>
                  </select>
                </label>
                <label>
                  CPF do pagador
                  <input name="cpf" inputMode="numeric" autoComplete="off" required placeholder="000.000.000-00" />
                </label>
                <button>{p.preco_avulso_centavos != null ? "Pagar avaliação" : "Assinar"}</button>
              </form>
            )}
          </section>
        ))}
      </div>
      <p className="suave">
        O pagamento é feito na página segura do Asaas. O SHAPE PRO não recebe nem guarda dados do seu cartão, e o CPF vai só para o emissor da
        cobrança.
      </p>

      {cmp.avulso && cmp.planos.length > 0 && (
        <>
          <h2>Avulso ou plano: quanto custa um ano</h2>
          <p className="suave">
            Considerando uma reavaliação a cada 3 meses ({cmp.avulso.reavaliacoes} por ano), que é o intervalo padrão.
          </p>
          <table>
            <thead>
              <tr>
                <th>Opção</th>
                <th>Custo em 12 meses</th>
                <th>O que inclui</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{cmp.avulso.reavaliacoes} avaliações avulsas</td>
                <td>{reais(cmp.avulso.por_ano)}</td>
                <td>As avaliações e 30 dias de app depois de cada uma</td>
              </tr>
              {cmp.planos.map((p) => (
                <tr key={p.codigo}>
                  <td>{p.nome}</td>
                  <td>
                    {p.anual_por_ano != null && <div>{reais(p.anual_por_ano)} no anual</div>}
                    {p.mensal_por_ano != null && <div className="suave">{reais(p.mensal_por_ano)} no mensal</div>}
                    {p.economia_anual != null && p.economia_anual > 0 && <div className="suave">o anual sai {reais(p.economia_anual)} mais barato</div>}
                  </td>
                  <td>{planos.find((x) => x.codigo === p.codigo)?.descricao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
