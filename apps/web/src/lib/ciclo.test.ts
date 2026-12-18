import { describe, expect, it } from "vitest";
import { andamentoCiclo, diasEntre, montarMetas, situacaoMeta, textoMeta, textoReavaliacao, type IndicadorMeta, type MetaCiclo } from "./ciclo";

const meta = (m: Partial<MetaCiclo> = {}): MetaCiclo => ({
  ordem: 1,
  indicador: "cintura",
  rotulo: "Cintura",
  unidade: "cm",
  valor_inicial: 90,
  valor_alvo: 86,
  prazo: "2027-03-15",
  ...m,
});

describe("ciclo da avaliação", () => {
  it("conta dias e o andamento entre avaliação e reavaliação", () => {
    expect(diasEntre("2026-12-01", "2027-03-01")).toBe(90);
    const a = andamentoCiclo({ inicio: "2026-12-01", proxima_reavaliacao: "2027-03-01" }, "2027-01-15");
    expect(a.faltam).toBe(45);
    expect(a.fracao).toBeCloseTo(0.5, 1);
    expect(andamentoCiclo({ inicio: "2026-12-01", proxima_reavaliacao: "2027-03-01" }, "2027-03-20")).toMatchObject({ fracao: 1, atrasada: true });
  });

  it("chama para marcar a reavaliação nos últimos 15 dias", () => {
    expect(textoReavaliacao(40)).toBe("Reavaliação em 40 dias");
    expect(textoReavaliacao(10)).toContain("marcar na loja");
    expect(textoReavaliacao(-3)).toContain("no prazo");
    expect(textoReavaliacao(-10)).toContain("atrasada");
  });

  it("calcula quanto falta para o alvo, para cima ou para baixo, sem julgar", () => {
    expect(situacaoMeta(meta(), 88)).toMatchObject({ falta: 2, fracao: 0.5, alcancada: false });
    expect(situacaoMeta(meta({ valor_inicial: 40, valor_alvo: 45, unidade: "kg" }), 46)).toMatchObject({ fracao: 1, alcancada: true });
    expect(situacaoMeta(meta(), 92).fracao).toBe(0);
    expect(situacaoMeta(meta()).atual).toBeUndefined();
    expect(situacaoMeta(meta()).falta).toBe(4);
  });

  it("escreve a meta de forma neutra", () => {
    expect(textoMeta(meta())).toBe("Cintura: de 90 cm para 86 cm até 15/03");
    expect(textoMeta(meta({ valor_inicial: null, unidade: "" , rotulo: "RCE", valor_alvo: 0.48 }))).toBe("RCE: para 0,48 até 15/03");
  });

  it("monta as metas a partir do formulário", () => {
    const ind: IndicadorMeta[] = [
      { codigo: "cintura", rotulo: "Cintura", unidade: "cm", grupo: "Circunferências", valor: 90 },
      { codigo: "massa", rotulo: "Peso", unidade: "kg", grupo: "Dados gerais", valor: 80.4 },
    ];
    const ok = montarMetas(
      [
        { indicador: "cintura", alvo: "86,5", prazo: "2027-03-01" },
        { indicador: "", alvo: "", prazo: "" },
      ],
      ind,
    );
    expect(ok.erro).toBeUndefined();
    expect(ok.metas).toEqual([{ indicador: "cintura", rotulo: "Cintura", unidade: "cm", valor_inicial: 90, valor_alvo: 86.5, prazo: "2027-03-01" }]);
    expect(montarMetas([{ indicador: "cintura", alvo: "", prazo: "2027-03-01" }], ind).erro).toContain("valor-alvo");
    expect(
      montarMetas(
        [
          { indicador: "massa", alvo: "78", prazo: "2027-03-01" },
          { indicador: "massa", alvo: "77", prazo: "2027-03-01" },
        ],
        ind,
      ).erro,
    ).toContain("mais de uma");
  });
});
