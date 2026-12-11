import { describe, expect, it } from "vitest";
import {
  avaliarSeguranca,
  avisoDeOrdem,
  classificarPressao,
  compilar,
  MENSAGEM_ENCAMINHAMENTO,
  mediaPressao,
  testesLiberados,
} from "./index";

describe("pressão arterial", () => {
  it("classifica pela pior das duas medidas", () => {
    expect(classificarPressao(118, 76).codigo).toBe("normal");
    expect(classificarPressao(125, 78).codigo).toBe("pre_hipertensao");
    expect(classificarPressao(118, 85).codigo).toBe("pre_hipertensao");
    expect(classificarPressao(142, 70).codigo).toBe("has_estagio_1");
    expect(classificarPressao(130, 101).codigo).toBe("has_estagio_2");
    expect(classificarPressao(185, 90).codigo).toBe("has_estagio_3");
  });
  it("média de duas medidas", () => {
    expect(mediaPressao([{ pas: 128, pad: 82 }, { pas: 124, pad: 78 }])).toEqual({ pas: 126, pad: 80 });
  });
});

describe("travas de segurança", () => {
  const liberacao = { data: "2026-12-01", medicoNome: "Dra. Exemplo", crm: "12345/CE", documentoId: "doc-1" };

  it("sem fatores de risco, nada é bloqueado", () => {
    const s = avaliarSeguranca({ parqAlgumSim: false, dorNoPeito: false, pressao: { pas: 118, pad: 76 } });
    expect(s).toEqual({ bloquearTestesMaximos: false, motivos: [], mensagem: null, liberadoPorMedico: false });
  });

  it("PAR-Q+ positivo bloqueia e encaminha ao médico", () => {
    const s = avaliarSeguranca({ parqAlgumSim: true, dorNoPeito: false });
    expect(s.bloquearTestesMaximos).toBe(true);
    expect(s.mensagem).toBe(MENSAGEM_ENCAMINHAMENTO);
  });

  it("pressão na faixa de hipertensão bloqueia", () => {
    const s = avaliarSeguranca({ parqAlgumSim: false, dorNoPeito: false, pressao: { pas: 145, pad: 88 } });
    expect(s.motivos).toEqual(["pressao_hipertensao"]);
    expect(s.bloquearTestesMaximos).toBe(true);
  });

  it("dor no peito bloqueia", () => {
    expect(avaliarSeguranca({ parqAlgumSim: false, dorNoPeito: true }).bloquearTestesMaximos).toBe(true);
  });

  it("liberação médica completa desbloqueia", () => {
    const s = avaliarSeguranca({ parqAlgumSim: true, dorNoPeito: false, liberacao });
    expect(s.bloquearTestesMaximos).toBe(false);
    expect(s.liberadoPorMedico).toBe(true);
  });

  it("liberação sem documento ou sem CRM não desbloqueia", () => {
    expect(avaliarSeguranca({ parqAlgumSim: true, dorNoPeito: false, liberacao: { ...liberacao, documentoId: "" } }).bloquearTestesMaximos).toBe(true);
    expect(avaliarSeguranca({ parqAlgumSim: true, dorNoPeito: false, liberacao: { ...liberacao, crm: "" } }).bloquearTestesMaximos).toBe(true);
  });

  it("a mensagem de encaminhamento nunca menciona produto ou loja", () => {
    expect(MENSAGEM_ENCAMINHAMENTO).not.toMatch(/suplement|produto|loja|shape/i);
  });

  it("testes máximos ficam indisponíveis com bloqueio; 1RM exige experiência", () => {
    const bloqueado = avaliarSeguranca({ parqAlgumSim: true, dorNoPeito: false });
    const r = testesLiberados(["wells", "cooper", "rm_estimado"], bloqueado, true);
    expect(r.map((x) => x.liberado)).toEqual([true, false, false]);
    const livre = avaliarSeguranca({ parqAlgumSim: false, dorNoPeito: false });
    const semExperiencia = testesLiberados(["rm_estimado"], livre, false);
    expect(semExperiencia[0]).toMatchObject({ liberado: false, motivo: expect.stringMatching(/experiência/) });
  });
});

describe("ordem da sessão", () => {
  it("avisa ao voltar para medidas de repouso depois de testes de esforço", () => {
    expect(avisoDeOrdem([1, 2, 3], 4)).toBeNull();
    expect(avisoDeOrdem([1, 2, 7], 2)).toMatch(/repouso/);
    expect(avisoDeOrdem([1, 2, 9], 8)).toMatch(/voltando/);
    expect(avisoDeOrdem([1, 2, 7], 9)).toBeNull();
  });
});

describe("linguagem de fórmulas", () => {
  it("respeita precedência e potência à direita", () => {
    expect(compilar("2 + 3 * 4").avaliar({})).toBe(14);
    expect(compilar("2 ^ 3 ^ 2").avaliar({})).toBe(512);
    expect(compilar("-2 ^ 2").avaliar({})).toBe(-4);
    expect(compilar("(2 + 3) * 4").avaliar({})).toBe(20);
  });
  it("funções e condicionais", () => {
    expect(compilar("log10(100) + sqrt(16)").avaliar({})).toBe(6);
    expect(compilar("se(x > 1, 10, 20)").avaliar({ x: 2 })).toBe(10);
    expect(compilar("x > 1 ? 10 : 20").avaliar({ x: 0 })).toBe(20);
  });
  it("lista as variáveis usadas", () => {
    expect(compilar("1.1 - 0.001*S + idade").variaveis).toEqual(["S", "idade"]);
  });
  it("recusa código arbitrário", () => {
    expect(() => compilar("process.exit()")).toThrow();
    expect(() => compilar("constructor(1)")).toThrow(/desconhecida/);
    expect(() => compilar("a; b")).toThrow();
  });
  it("acusa variável sem valor e divisão por zero", () => {
    expect(() => compilar("x + 1").avaliar({})).toThrow(/sem valor/);
    expect(() => compilar("1 / 0").avaliar({})).toThrow(/zero/);
  });
});
