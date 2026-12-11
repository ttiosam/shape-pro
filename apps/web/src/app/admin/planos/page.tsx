import { core, type Plano } from "@/lib/dados";
import { salvarPlano } from "../acoes";

export const dynamic = "force-dynamic";

const reais = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

export default async function Planos({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const { data } = await (await core()).from("plano").select("*").order("ordem");
  const planos = (data ?? []) as Plano[];
  return (
    <main>
      <h1>Planos e preços</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="grade">
        {planos.map((p) => (
          <form key={p.id} action={salvarPlano} className="cartao formulario">
            <input type="hidden" name="id" value={p.id} />
            <label>
              Nome
              <input name="nome" defaultValue={p.nome} required />
            </label>
            <label>
              Descrição
              <textarea name="descricao" defaultValue={p.descricao} rows={4} />
            </label>
            <label>
              Preço avulso (R$)
              <input name="avulso" inputMode="decimal" defaultValue={reais(p.preco_avulso_centavos)} />
            </label>
            <label>
              Mensal (R$/mês)
              <input name="mensal" inputMode="decimal" defaultValue={reais(p.preco_mensal_centavos)} />
            </label>
            <label>
              Anual (R$/mês equivalente)
              <input name="anual" inputMode="decimal" defaultValue={reais(p.preco_anual_mensal_centavos)} />
            </label>
            <label>
              Desconto de membro na loja (%)
              <input name="desconto" inputMode="decimal" defaultValue={String(p.desconto_membro_pct)} />
            </label>
            <label className="check">
              <input type="checkbox" name="ativo" defaultChecked={p.ativo} />
              <span>Plano ativo</span>
            </label>
            <button>Salvar {p.nome}</button>
          </form>
        ))}
      </div>
    </main>
  );
}
