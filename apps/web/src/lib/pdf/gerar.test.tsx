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

  it("inclui logo, comparação com a anterior, fotos e observações", async () => {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const logo = await readFile(join(__dirname, "../../../public/marca/logo-branco.png"));
    const foto = await readFile(join(__dirname, "../../../public/marca/icone-192.png"));
    const resumo: Resumo = {
      cabecalho: { aluno: "Pessoa Fictícia", idade: 30, sexo: "feminino", data: "10/02/2027", realizadaEm: "10/02/2027 08:30", profissional: "Prof", cref: "1-G/CE", versao: 1, proximaReavaliacao: null },
      secoes: [],
      composicao: [{ protocolo: "Petroski, 4 dobras", versao: 2, formula: "1.02 - 0.0006*S", percentualGordura: "22,1", massaMagra: "48,3" }],
      zonas: [],
      postural: [],
      observacoes: "Manter o treino de força.",
      referencias: [],
    };
    const pdf = await gerarPdf(resumo, {
      logo,
      comparacao: {
        antes: "10/01/2027",
        depois: "10/02/2027",
        linhas: [{ grupo: "Dados gerais", codigo: "massa", rotulo: "Peso", unidade: "kg", antes: 64, depois: 62, diferenca: -2, direcao: "reducao" }],
      },
      fotos: [{ vista: "Frontal", atual: { data: foto, format: "png" }, anterior: { data: foto, format: "png" } }],
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(20000);
  }, 30000);
});
