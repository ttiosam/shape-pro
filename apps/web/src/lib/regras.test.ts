import { describe, expect, it } from "vitest";
import { crefValido, economiaAnual, formatarCentavos, idadeEmAnos, podeSeCadastrar } from "./regras";

describe("idade e cadastro", () => {
  const ref = new Date("2026-12-11T12:00:00");
  it("calcula a idade antes e depois do aniversário", () => {
    expect(idadeEmAnos("2008-12-11", ref)).toBe(18);
    expect(idadeEmAnos("2008-12-12", ref)).toBe(17);
    expect(idadeEmAnos("1990-01-01", ref)).toBe(36);
  });
  it("bloqueia menores de 18", () => {
    expect(podeSeCadastrar("2008-12-12", ref)).toBe(false);
    expect(podeSeCadastrar("2008-12-11", ref)).toBe(true);
  });
  it("rejeita data inválida", () => {
    expect(() => idadeEmAnos("abc", ref)).toThrow();
  });
});

describe("dinheiro", () => {
  it("formata centavos em reais", () => {
    expect(formatarCentavos(20000).replace(/\s/g, " ")).toBe("R$ 200,00");
    expect(formatarCentavos(null)).toBe("—");
  });
  it("calcula a economia do plano anual", () => {
    expect(economiaAnual(11900, 9900)).toBe(24000);
    expect(economiaAnual(9900, 11900)).toBe(0);
  });
});

describe("CREF", () => {
  it("aceita os formatos G e P", () => {
    expect(crefValido("012345-G")).toBe(true);
    expect(crefValido("12345-p")).toBe(true);
    expect(crefValido("12345")).toBe(false);
  });
});
