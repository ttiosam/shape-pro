/**
 * Simulador de margem por plano, por cliente e por mês. Tudo em centavos.
 * Os parâmetros são estimativas do admin; o banco só fornece preços e o
 * comportamento observado de coins.
 */

export interface ParametrosGerais {
  /** Taxa percentual do gateway por cobrança (ex.: 2.99). */
  taxaGatewayPct: number;
  /** Taxa fixa do gateway por cobrança, em centavos. */
  taxaGatewayFixaCentavos: number;
  /** Impostos sobre a receita, em % (ex.: Simples Nacional). */
  impostoPct: number;
  /** Custo de uma hora do profissional, em centavos. */
  custoHoraProfissionalCentavos: number;
  /** Infraestrutura (banco, hospedagem, push) por cliente/mês, em centavos. */
  custoAppPorClienteCentavos: number;
  /** Custo de referência de 1 Shape Coin, em centavos. */
  custoCoinCentavos: number;
}

export interface ParametrosPlano {
  nome: string;
  precoMensalCentavos: number;
  precoAnualMensalCentavos: number;
  /** Fração dos clientes no anual (0 a 1). */
  fracaoAnual: number;
  /** Horas de avaliação/reavaliação por cliente por ano. */
  horasAvaliacaoAno: number;
  /** Minutos de acompanhamento (feedback, ajustes, chat) por cliente/mês. */
  minutosAcompanhamentoMes: number;
  /** Coins emitidos por cliente/mês e fração que vira resgate. */
  coinsMes: number;
  taxaResgate: number;
  /** Compras médias na loja por cliente/mês e o desconto de membro do plano. */
  comprasLojaMesCentavos: number;
  descontoMembroPct: number;
  clientes: number;
}

export interface ResultadoPlano {
  receita: number;
  gateway: number;
  impostos: number;
  profissional: number;
  app: number;
  coins: number;
  descontoMembro: number;
  custoTotal: number;
  margem: number;
  /** Margem sobre a receita (0 a 1); null sem receita. */
  margemPct: number | null;
  margemTotalMes: number;
}

const arred = (v: number) => Math.round(v);

export function simularPlano(p: ParametrosPlano, g: ParametrosGerais): ResultadoPlano {
  const fa = Math.min(1, Math.max(0, p.fracaoAnual));
  const receita = (1 - fa) * p.precoMensalCentavos + fa * p.precoAnualMensalCentavos;
  // Mensal: uma cobrança por mês. Anual: uma cobrança por ano (a taxa fixa se dilui em 12).
  const gateway =
    (receita * g.taxaGatewayPct) / 100 + (1 - fa) * g.taxaGatewayFixaCentavos + (fa * g.taxaGatewayFixaCentavos) / 12;
  const impostos = (receita * g.impostoPct) / 100;
  const profissional =
    (p.horasAvaliacaoAno * g.custoHoraProfissionalCentavos) / 12 + (p.minutosAcompanhamentoMes / 60) * g.custoHoraProfissionalCentavos;
  const coins = p.coinsMes * Math.min(1, Math.max(0, p.taxaResgate)) * g.custoCoinCentavos;
  const descontoMembro = (p.comprasLojaMesCentavos * p.descontoMembroPct) / 100;
  const custoTotal = gateway + impostos + profissional + g.custoAppPorClienteCentavos + coins + descontoMembro;
  const margem = receita - custoTotal;
  return {
    receita: arred(receita),
    gateway: arred(gateway),
    impostos: arred(impostos),
    profissional: arred(profissional),
    app: arred(g.custoAppPorClienteCentavos),
    coins: arred(coins),
    descontoMembro: arred(descontoMembro),
    custoTotal: arred(custoTotal),
    margem: arred(margem),
    margemPct: receita > 0 ? margem / receita : null,
    margemTotalMes: arred(margem * Math.max(0, p.clientes)),
  };
}

/** Quantos clientes cobrem um custo fixo mensal (aluguel, equipe fixa); null se a margem não é positiva. */
export function pontoDeEquilibrio(margemPorCliente: number, custoFixoMesCentavos: number): number | null {
  if (margemPorCliente <= 0) return null;
  return Math.ceil(custoFixoMesCentavos / margemPorCliente);
}

/** Margem da avaliação avulsa (uma cobrança, uma avaliação de `horas`). */
export function simularAvulsa(precoCentavos: number, horas: number, g: ParametrosGerais): { custo: number; margem: number } {
  const custo =
    (precoCentavos * (g.taxaGatewayPct + g.impostoPct)) / 100 + g.taxaGatewayFixaCentavos + horas * g.custoHoraProfissionalCentavos;
  return { custo: arred(custo), margem: arred(precoCentavos - custo) };
}
