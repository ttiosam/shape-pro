import { describe, expect, it } from "vitest";
import { chamadaDoCard, primeiroEUltimoNome, tamanhoDestaque } from "./stories";

describe("card para Stories", () => {
  it("monta a chamada por tipo", () => {
    expect(chamadaDoCard({ tipo: "nivel", titulo: "", detalhe: "", valor: "Elite" })).toEqual({ linha: "Cheguei ao nível", destaque: "Elite" });
    expect(chamadaDoCard({ tipo: "semanas", titulo: "", detalhe: "", valor: "6" }).destaque).toBe("6 semanas");
  });
  it("reduz o destaque longo", () => {
    expect(tamanhoDestaque("Elite")).toBeGreaterThan(tamanhoDestaque("Desafio de verão 30 dias"));
  });
  it("encurta o nome", () => {
    expect(primeiroEUltimoNome("Mariana Costa Lima")).toBe("Mariana Lima");
  });
});
