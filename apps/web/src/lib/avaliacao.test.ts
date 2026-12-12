import { describe, expect, it } from "vitest";
import { PROTOCOLOS_COMPOSICAO, teste } from "@shape/protocolos";
import {
  calcularComposicaoVarios,
  calcularDerivadas,
  consolidarRespostas,
  entradaComposicao,
  variaveisBase,
  type ProtocoloBanco,
} from "./avaliacao";

const doBanco = (codigo: string): ProtocoloBanco => {
  const p = PROTOCOLOS_COMPOSICAO.find((x) => x.codigo === codigo)!;
  return { ...p, observacao: p.observacao ?? null };
};

describe("consolidação das respostas", () => {
  it("dobras pela mediana; preensão pela melhor de cada lado; pressão pela média", () => {
    const dobras = consolidarRespostas(teste("dobras_cutaneas").campos, [
      { campo: "peitoral", tentativa: 1, valor: 10 },
      { campo: "peitoral", tentativa: 2, valor: 12 },
      { campo: "peitoral", tentativa: 3, valor: 11 },
    ]);
    expect(dobras.peitoral).toBe(11);
    const preensao = consolidarRespostas(teste("preensao").campos, [
      { campo: "preensao", lado: "D", tentativa: 1, valor: 40 },
      { campo: "preensao", lado: "D", tentativa: 2, valor: 44 },
      { campo: "preensao", lado: "E", tentativa: 1, valor: 38 },
    ]);
    expect(preensao).toEqual({ preensao_D: 44, preensao_E: 38 });
    const sinais = consolidarRespostas(teste("sinais_repouso").campos, [
      { campo: "pas", tentativa: 1, valor: 128 },
      { campo: "pas", tentativa: 2, valor: 124 },
    ]);
    expect(sinais.pas).toBe(126);
  });
});

describe("derivadas", () => {
  it("calcula IMC, RCQ e RCE quando há as medidas, e pula o que falta", () => {
    const t = teste("antropometria");
    const vals = consolidarRespostas(t.campos, [
      { campo: "massa", valor: 80 },
      { campo: "estatura", valor: 180 },
      { campo: "perimetro_cintura", valor: 85 },
    ]);
    const r = calcularDerivadas(t.derivadas!, { ...variaveisBase({ idade: 30, sexo: "masculino" }), ...vals });
    expect(r.map((x) => x.codigo)).toEqual(["imc", "rce"]);
    expect(r[0]!.valor).toBeCloseTo(24.6914, 4);
  });
});

describe("composição na sessão", () => {
  it("aplica vários protocolos lado a lado e calcula o peso para a meta", () => {
    const entrada = entradaComposicao({
      sexo: "masculino",
      idade: 40,
      antropometria: { massa: 80, estatura: 180 },
      dobras: { triceps: 15, subescapular: 20, peitoral: 12, axilar_media: 15, suprailiaca: 20, abdominal: 25, coxa: 13 },
    })!;
    const { linhas, resultados } = calcularComposicaoVarios([doBanco("jp3"), doBanco("jp7")], entrada, "siri", 15);
    expect(linhas.map((l) => l.protocolo)).toEqual(["jp3", "jp7"]);
    expect(linhas[1]!.percentualGordura).toBeCloseTo(18.6653, 3);
    const meta = resultados.find((r) => r.protocolo === "jp7" && r.codigo === "peso_meta")!;
    expect(meta.valor).toBeCloseTo(linhas[1]!.massaMagraKg! / 0.85, 9);
    expect(resultados.every((r) => r.protocolo_versao === 1)).toBe(true);
  });

  it("sem massa e estatura não calcula composição", () => {
    expect(entradaComposicao({ sexo: "feminino", idade: 30, antropometria: {}, dobras: {} })).toBeNull();
  });

  it("protocolo com medida faltando vira linha com erro, sem derrubar os outros", () => {
    const entrada = entradaComposicao({
      sexo: "masculino",
      idade: 30,
      antropometria: { massa: 80, estatura: 180 },
      dobras: { peitoral: 15, abdominal: 25, coxa: 20 },
    })!;
    const { linhas } = calcularComposicaoVarios([doBanco("jp3"), doBanco("jp7")], entrada, "siri", null);
    expect(linhas[0]!.erro).toBeUndefined();
    expect(linhas[1]!.erro).toMatch(/faltam medidas/);
  });
});

describe("zonas de Karvonen", () => {
  it("usa a FC máxima medida quando existe", async () => {
    const { resultadosZonas } = await import("./avaliacao");
    const z = resultadosZonas({ fcRepouso: 60, fcMaxMedida: 190, idade: 30 });
    expect(z).toHaveLength(5);
    // Zona 1: 60 + 0,5 × 130 = 125 até 60 + 0,6 × 130 = 138
    expect(z[0]).toMatchObject({ codigo: "zona_1", valor: 125, detalhes: { fc_max: 138, fc_maxima_origem: "medida" } });
    expect(z[4]!.detalhes).toMatchObject({ fc_max: 190 });
  });

  it("estima por Tanaka sem medida e não calcula sem FC de repouso", async () => {
    const { resultadosZonas } = await import("./avaliacao");
    const z = resultadosZonas({ fcRepouso: 60, idade: 40 });
    expect(z[4]!.detalhes).toMatchObject({ fc_maxima: 180, fc_maxima_origem: "Tanaka et al., 2001" });
    expect(resultadosZonas({ idade: 40 })).toEqual([]);
  });
});
