import { describe, expect, it } from "vitest";
import { TESTES } from "@shape/protocolos";
import {
  compararAvaliacoes,
  deDataHoraLocal,
  diferencaTexto,
  direcao,
  idadeEm,
  indicadoresAntropometricos,
  indicadoresComposicao,
  massasDoPercentual,
  paraDataHoraLocal,
  ordenarProtocolosDobras,
  progressoEtapas,
  type AvaliacaoComparavel,
} from "./avaliacao-fisica";

const antropo = TESTES.find((t) => t.codigo === "antropometria")!;
const bia = TESTES.find((t) => t.codigo === "bioimpedancia")!;

const r = (teste_codigo: string, campo_codigo: string, valor: number, lado = "") => ({
  teste_codigo,
  campo_codigo,
  lado,
  tentativa: 1,
  valor,
  fora_da_faixa_confirmado: false,
});

describe("cálculos da composição corporal", () => {
  it("IMC, RCQ e RCE com as unidades certas (kg, cm → m)", () => {
    const i = Object.fromEntries(
      indicadoresAntropometricos({ massa: 80, estatura: 180, perimetro_cintura: 90, perimetro_quadril: 100 }).map((x) => [x.codigo, x.valor]),
    );
    expect(i.imc).toBeCloseTo(80 / 1.8 ** 2, 10);
    expect(i.rcq).toBeCloseTo(0.9, 10);
    expect(i.rce).toBeCloseTo(0.5, 10);
  });

  it("massa de gordura = peso × %G / 100 e massa livre de gordura = peso − massa de gordura", () => {
    expect(massasDoPercentual(80, 20)).toEqual({ massaGordura: 16, massaLivreGordura: 64 });
  });

  it("massa muscular só aparece se informada pela bioimpedância, marcada como valor do aparelho", () => {
    const sem = indicadoresComposicao({ antropometria: { massa: 80, estatura: 180 }, resultados: [], nomesProtocolo: {} });
    expect(sem.some((x) => x.codigo.startsWith("massa_muscular"))).toBe(false);
    const com = indicadoresComposicao({
      antropometria: { massa: 80, estatura: 180 },
      resultados: [],
      nomesProtocolo: {},
      bioimpedancia: { bia_percentual_gordura: 20, bia_massa_muscular: 35 },
    });
    expect(com.find((x) => x.codigo === "massa_muscular:bia")).toMatchObject({ valor: 35, origem: "informado" });
    expect(com.find((x) => x.codigo === "massa_magra:bia")).toMatchObject({ valor: 64, rotulo: "Massa livre de gordura (bioimpedância)" });
  });

  it("resultados de dobras saem como estimativa, com protocolo e versão", () => {
    const ind = indicadoresComposicao({
      antropometria: { massa: 80, estatura: 180 },
      resultados: [
        { codigo: "percentual_gordura", valor: 18, unidade: "%", protocolo_codigo: "petroski4", protocolo_versao: 2 },
        { codigo: "massa_magra", valor: 65.6, unidade: "kg", protocolo_codigo: "petroski4", protocolo_versao: 2 },
      ],
      nomesProtocolo: { petroski4: "Petroski, 4 dobras" },
    });
    const pg = ind.find((x) => x.codigo === "percentual_gordura:petroski4")!;
    expect(pg.origem).toBe("estimado");
    expect(pg.fonte).toBe("Petroski, 4 dobras v2");
    expect(ind.find((x) => x.codigo === "massa_magra:petroski4")!.rotulo).toBe("Massa livre de gordura");
  });
});

describe("indicadores de preenchimento", () => {
  it("aponta o que falta em cada etapa, com lado direito e esquerdo", () => {
    const p = progressoEtapas({
      realizadaEm: "2026-12-16T10:00",
      sexo: "feminino",
      antropometria: { massa: 60, estatura: 165, perimetro_cintura: 70, perimetro_braco_relaxado_D: 28 },
      camposAntropometria: antropo.campos,
      protocolos: ["jp3"],
      dobrasExigidas: ["triceps", "suprailiaca", "coxa"],
      dobrasMedidas: { triceps: 15 },
      biaPercentual: null,
      fotosPorVista: { anterior: 1 },
      consentimentoFotos: true,
    });
    expect(p[1].status).toBe("completa");
    expect(p[2].status).toBe("completa");
    expect(p[3].faltando).toEqual(["suprailiaca", "coxa"]);
    expect(p[4].status).toBe("parcial");
    expect(p[4].faltando).toContain("Braço relaxado esquerdo");
    expect(p[4].faltando).not.toContain("Ombros (opcional)");
    expect(p[6].faltando).toEqual(["foto lateral", "foto posterior"]);
  });

  it("sem protocolo escolhido, a etapa 2 fica pendente e a de dobras avisa", () => {
    const p = progressoEtapas({
      realizadaEm: "2026-12-16T10:00",
      sexo: "feminino",
      antropometria: {},
      camposAntropometria: antropo.campos,
      protocolos: [],
      dobrasExigidas: [],
      dobrasMedidas: {},
      biaPercentual: null,
      fotosPorVista: {},
      consentimentoFotos: false,
    });
    expect(p[2]).toEqual({ status: "vazia", faltando: ["escolher o protocolo"] });
    expect(p[3].faltando).toEqual(["escolher o protocolo na etapa 2"]);
  });
});

describe("ordem dos protocolos de dobras", () => {
  it("mostra Pollock 7, Pollock 3, Faulkner, Petroski e Yuhasz primeiro", () => {
    const lista = ["guedes3", "yuhasz6", "petroski4", "jp3", "durnin_womersley4", "faulkner4", "jp7"].map((codigo) => ({ codigo, nome: codigo }));
    expect(ordenarProtocolosDobras(lista).map((p) => p.codigo)).toEqual([
      "jp7",
      "jp3",
      "faulkner4",
      "petroski4",
      "yuhasz6",
      "durnin_womersley4",
      "guedes3",
    ]);
  });
});

describe("comparação entre avaliações", () => {
  const av = (id: string, data: string, massa: number, cintura: number, braco: number, pg?: number, prot = "jp3"): AvaliacaoComparavel => ({
    id,
    realizada_em: data,
    respostas: [
      r("antropometria", "massa", massa),
      r("antropometria", "estatura", 170),
      r("antropometria", "perimetro_cintura", cintura),
      r("antropometria", "perimetro_quadril", 100),
      r("antropometria", "perimetro_braco_relaxado", braco, "D"),
      r("bioimpedancia", "bia_massa_muscular", 30),
    ],
    resultados: pg == null ? [] : [{ codigo: "percentual_gordura", valor: pg, unidade: "%", protocolo_codigo: prot, protocolo_versao: 1 }],
  });

  it("ordena por data, calcula diferenças e marca aumento, redução ou estável sem julgar", () => {
    const linhas = compararAvaliacoes({
      antes: av("b", "2027-02-10T10:00:00Z", 78, 88, 33.2, 20),
      depois: av("a", "2027-01-10T10:00:00Z", 80, 90, 33, 22),
      camposAntropometria: antropo.campos,
      camposBioimpedancia: bia.campos,
      nomesProtocolo: { jp3: "J&P 3" },
    });
    const peso = linhas.find((l) => l.codigo === "massa")!;
    expect(peso).toMatchObject({ antes: 80, depois: 78, diferenca: -2, direcao: "reducao" });
    expect(diferencaTexto(peso)).toBe("−2,0 kg");
    expect(linhas.find((l) => l.codigo === "percentual_gordura:jp3")).toMatchObject({ antes: 22, depois: 20, direcao: "reducao" });
    expect(linhas.find((l) => l.codigo === "perimetro_braco_relaxado_D")).toMatchObject({ rotulo: "Braço relaxado direito", direcao: "estavel" });
    expect(linhas.find((l) => l.codigo === "bia_massa_muscular")).toMatchObject({ direcao: "estavel" });
    expect(linhas.some((l) => "melhora" in l)).toBe(false);
  });

  it("protocolos diferentes não são comparados entre si", () => {
    const linhas = compararAvaliacoes({
      antes: av("a", "2027-01-10T10:00:00Z", 80, 90, 33, 22, "jp3"),
      depois: av("b", "2027-02-10T10:00:00Z", 78, 88, 33, 20, "petroski4"),
      camposAntropometria: antropo.campos,
      nomesProtocolo: {},
    });
    const jp3 = linhas.find((l) => l.codigo === "percentual_gordura:jp3")!;
    expect(jp3.diferenca).toBeUndefined();
    expect(jp3.observacao).toMatch(/mesmo protocolo/);
  });

  it("limites de estabilidade por unidade", () => {
    expect(direcao(0.3, "cm")).toBe("estavel");
    expect(direcao(0.6, "cm")).toBe("aumento");
    expect(direcao(-0.005, "")).toBe("estavel");
  });
});

describe("datas", () => {
  it("idade completa na data da avaliação", () => {
    expect(idadeEm("1990-06-20", "2025-06-19T15:00:00Z")).toBe(34);
    expect(idadeEm("1990-06-20", "2025-06-20T15:00:00Z")).toBe(35);
  });
  it("data e hora local de Brasília ida e volta", () => {
    const iso = deDataHoraLocal("2025-06-19T10:00");
    expect(iso).toBe("2025-06-19T13:00:00.000Z");
    expect(paraDataHoraLocal(iso)).toBe("2025-06-19T10:00");
  });
});
