import { describe, expect, it } from "vitest";
import { gerarPdf } from "./gerar";
import type { Resumo } from "../resumo";

describe("PDF da avaliação", () => {
  it("gera um PDF válido com o resumo", async () => {
    const resumo: Resumo = {
      cabecalho: { aluno: "Pessoa Fictícia", idade: 30, sexo: "feminino", data: "10/12/2026", profissional: "Prof Fictício", cref: "000000-G/CE", versao: 1, proximaReavaliacao: "10/03/2027" },
      secoes: [{ bloco: 3, titulo: "Antropometria", testes: [{ nome: "Antropometria", itens: [{ codigo: "massa", rotulo: "Massa", valor: "62,0", unidade: "kg" }] }] }],
      composicao: [{ protocolo: "J&P 3", percentualGordura: "22,1", massaMagra: "48,3" }],
      zonas: [{ zona: "Zona 1", nome: "Recuperação", faixa: "120 a 132 bpm" }],
      postural: [{ vista: "Anterior", achado: "Joelhos: Valgo", grau: "leve" }],
      referencias: ["Siri, 1961"],
    };
    const pdf = await gerarPdf(resumo);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  }, 30000);
});
