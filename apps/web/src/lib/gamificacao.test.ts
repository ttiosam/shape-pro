import { describe, expect, it } from "vitest";
import {
  custoReferencia,
  descreverBeneficio,
  descreverLancamento,
  normalizarCodigo,
  progressoNivel,
  tipoDeCodigo,
} from "./gamificacao";

const NIVEIS = [
  { nome: "Iniciante", xp: 0 },
  { nome: "Consistente", xp: 1000 },
  { nome: "Performance", xp: 4000 },
  { nome: "Elite", xp: 10000 },
];

describe("progressoNivel", () => {
  it("calcula nível atual, próximo e quanto falta", () => {
    expect(progressoNivel(0, NIVEIS)).toMatchObject({ atual: { nome: "Iniciante" }, proximo: { nome: "Consistente" }, falta: 1000, fracao: 0 });
    expect(progressoNivel(2500, NIVEIS)).toMatchObject({ atual: { nome: "Consistente" }, falta: 1500, fracao: 0.5 });
    expect(progressoNivel(1000, NIVEIS).atual.nome).toBe("Consistente");
  });
  it("no último nível não há próximo", () => {
    expect(progressoNivel(25000, NIVEIS)).toMatchObject({ atual: { nome: "Elite" }, proximo: null, falta: 0, fracao: 1 });
  });
  it("aceita níveis fora de ordem", () => {
    expect(progressoNivel(5000, [...NIVEIS].reverse()).atual.nome).toBe("Performance");
  });
});

describe("textos", () => {
  it("descreve lançamentos do extrato", () => {
    expect(descreverLancamento({ origem: "evento", evento: "treino_concluido", valor: 10, observacao: null })).toBe("Treino concluído");
    expect(descreverLancamento({ origem: "resgate", evento: null, valor: -40, observacao: "Coqueteleira" })).toBe("Resgate: Coqueteleira");
    expect(descreverLancamento({ origem: "estorno", evento: null, valor: 40, observacao: null })).toMatch(/devolvidos/);
    expect(descreverLancamento({ origem: "expiracao", evento: null, valor: -5, observacao: null })).toBe("Coins vencidos");
  });
  it("descreve o benefício", () => {
    expect(descreverBeneficio("desconto_pct", 10)).toBe("10% de desconto");
    expect(descreverBeneficio("valor_fixo", 1500)).toMatch(/15,00 de desconto/);
    expect(descreverBeneficio("brinde", null)).toBe("Brinde");
  });
  it("custo de referência em centavos", () => {
    expect(custoReferencia(300, 5)).toBe(1500);
  });
});

describe("códigos do caixa", () => {
  it("normaliza e reconhece cupom e cartão de membro", () => {
    expect(normalizarCodigo(" ab2c-d3ef ")).toBe("AB2CD3EF");
    expect(tipoDeCodigo("AB2CD3EF")).toBe("cupom");
    expect(tipoDeCodigo("MAB2CD3EFG")).toBe("membro");
    expect(tipoDeCodigo("RAB2CD3EFG")).toBe("reserva");
    expect(tipoDeCodigo("AB10")).toBeNull();
  });
});
