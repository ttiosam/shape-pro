import Link from "next/link";
import { core } from "@/lib/dados";
import Simulador, { type PlanoBase } from "./Simulador";

export const dynamic = "force-dynamic";

interface Dados {
  planos: {
    codigo: string;
    nome: string;
    avulso: number | null;
    mensal: number | null;
    anual_mensal: number | null;
    desconto_membro_pct: number;
    inclui_chat: boolean;
    ativos_mensal: number;
    ativos_anual: number;
  }[];
  clientes_ativos: number;
  custo_coin_centavos: number;
  coins_emitidos_por_cliente_mes: number | null;
  taxa_resgate: number | null;
}

export default async function PaginaSimulador() {
  const { data, error } = await (await core()).rpc("dados_simulador");
  if (error) return <main><p className="erro">{error.message}</p></main>;
  const d = data as Dados;
  const avulsa = d.planos.find((p) => p.avulso)?.avulso ?? 20000;
  const planos: PlanoBase[] = d.planos
    .filter((p) => p.mensal)
    .map((p) => {
      const total = p.ativos_mensal + p.ativos_anual;
      return {
        nome: p.nome,
        precoMensalCentavos: p.mensal ?? 0,
        precoAnualMensalCentavos: p.anual_mensal ?? p.mensal ?? 0,
        fracaoAnual: total > 0 ? p.ativos_anual / total : 0.3,
        horasAvaliacaoAno: 4,
        minutosAcompanhamentoMes: p.inclui_chat ? 60 : 20,
        coinsMes: d.coins_emitidos_por_cliente_mes ?? 150,
        taxaResgate: d.taxa_resgate ?? 0.5,
        comprasLojaMesCentavos: 15000,
        descontoMembroPct: Number(p.desconto_membro_pct),
        clientes: total,
      };
    });
  return (
    <main>
      <p>
        <Link href="/admin">← Painel</Link>
      </p>
      <h1>Simulador de margem por plano</h1>
      <p className="suave">
        Valores por cliente e por mês. Preços e quantidade de assinantes vêm do cadastro; coins emitidos e taxa de resgate vêm dos últimos 90
        dias {d.coins_emitidos_por_cliente_mes === null && "(ainda sem histórico: valores sugeridos)"}. Os demais campos são estimativas
        suas: confira as taxas da sua conta no Asaas e a alíquota com a contabilidade. Nada aqui é salvo.
      </p>
      <Simulador planos={planos} avulsaCentavos={avulsa} custoCoinCentavos={Number(d.custo_coin_centavos)} />
    </main>
  );
}
