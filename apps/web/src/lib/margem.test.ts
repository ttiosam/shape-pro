import { describe, expect, it } from "vitest";
import { pontoDeEquilibrio, simularAvulsa, simularPlano, type ParametrosGerais, type ParametrosPlano } from "./margem";

const G: ParametrosGerais = {
  taxaGatewayPct: 3,
  taxaGatewayFixaCentavos: 50,
  impostoPct: 6,
  custoHoraProfissionalCentavos: 6000,
  custoAppPorClienteCentavos: 200,
  custoCoinCentavos: 5,
};
const P: ParametrosPlano = {
  nome: "Evolução",
  precoMensalCentavos: 11900,
  precoAnualMensalCentavos: 9900,
  fracaoAnual: 0,
  horasAvaliacaoAno: 4,
  minutosAcompanhamentoMes: 30,
  coinsMes: 100,
  taxaResgate: 0.5,
  comprasLojaMesCentavos: 20000,
  descontoMembroPct: 5,
  clientes: 10,
};

describe("simularPlano", () => {
  it("soma cada custo por cliente e mês", () => {
    const r = simularPlano(P, G);
    expect(r.receita).toBe(11900);
    expect(r.gateway).toBe(357 + 50);
    expect(r.impostos).toBe(714);
    expect(r.profissional).toBe(2000 + 3000);
    expect(r.coins).toBe(250);
    expect(r.descontoMembro).toBe(1000);
    expect(r.custoTotal).toBe(407 + 714 + 5000 + 200 + 250 + 1000);
    expect(r.margem).toBe(11900 - r.custoTotal);
    expect(r.margemTotalMes).toBe(r.margem * 10);
  });
  it("no anual a receita cai e a taxa fixa se dilui em 12 cobranças", () => {
    const r = simularPlano({ ...P, fracaoAnual: 1 }, G);
    expect(r.receita).toBe(9900);
    expect(r.gateway).toBe(Math.round(297 + 50 / 12));
  });
  it("mistura mensal e anual pela fração", () => {
    expect(simularPlano({ ...P, fracaoAnual: 0.5 }, G).receita).toBe(10900);
  });
  it("sem receita não há margem percentual", () => {
    expect(simularPlano({ ...P, precoMensalCentavos: 0 }, G).margemPct).toBeNull();
  });
});

describe("apoios", () => {
  it("ponto de equilíbrio", () => {
    expect(pontoDeEquilibrio(2500, 1_000_000)).toBe(400);
    expect(pontoDeEquilibrio(0, 1000)).toBeNull();
  });
  it("avulsa", () => {
    expect(simularAvulsa(20000, 1, G)).toEqual({ custo: 1800 + 50 + 6000, margem: 20000 - 7850 });
  });
});
