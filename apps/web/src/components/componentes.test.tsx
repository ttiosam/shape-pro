import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GraficoEvolucao } from "./GraficoEvolucao";
import { ResumoAvaliacao } from "./ResumoAvaliacao";
import { codigoDe } from "@/app/pro/modelos/EditorModelo";

describe("componentes de resultado", () => {
  it("gráfico com rótulo do último valor, descrição acessível e tabela de valores", () => {
    const html = renderToStaticMarkup(
      <GraficoEvolucao
        serie={{
          chave: "massa",
          rotulo: "Massa corporal",
          unidade: "kg",
          pontos: [
            { data: "2026-01-10T12:00:00Z", valor: 82 },
            { data: "2026-04-10T12:00:00Z", valor: 80.4 },
            { data: "2026-07-10T12:00:00Z", valor: 79 },
          ],
        }}
      />,
    );
    expect(html).toContain('aria-label="Massa corporal: de 82 para 79 kg"');
    expect(html).toContain("Ver valores");
    expect(html.match(/<circle/g)).toHaveLength(3);
  });

  it("resumo mostra classificação e assinatura", () => {
    const html = renderToStaticMarkup(
      <ResumoAvaliacao
        resumo={{
          cabecalho: { aluno: "Pessoa Fictícia", idade: 30, sexo: "feminino", data: "10/12/2026", profissional: "Prof", cref: "1-G/CE", versao: 2, proximaReavaliacao: null },
          secoes: [{ bloco: 9, titulo: "Capacidade cardiorrespiratória", testes: [{ nome: "Cooper", itens: [{ codigo: "vo2", rotulo: "VO2máx", valor: "45,0", unidade: "ml/kg/min", classificacao: "Bom" }] }] }],
          composicao: [],
          zonas: [],
          postural: [],
          referencias: ["Cooper, 1968"],
        }}
      />,
    );
    expect(html).toContain("Bom");
    expect(html).toContain("versão 2");
    expect(html).toContain("CREF 1-G/CE");
  });

  it("código do campo personalizado vem do rótulo", () => {
    expect(codigoDe("Tempo 400 m")).toBe("tempo_400_m");
    expect(codigoDe("Força máxima (kgf)")).toBe("forca_maxima_kgf");
    expect(codigoDe("10 saltos")).toBe("c_10_saltos");
  });
});
