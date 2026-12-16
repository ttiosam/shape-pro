/**
 * Testes das fórmulas. Os valores esperados foram calculados de forma
 * independente (fora deste código) a partir das equações publicadas. O
 * responsável técnico ainda precisa conferir com os exemplos resolvidos das
 * publicações originais antes do lançamento (Anexo A, princípio 4).
 */
import { describe, expect, it } from "vitest";
import {
  BATERIAS,
  brozek,
  calcularComposicao,
  calcularVarios,
  classificar,
  compilar,
  consolidar,
  consolidarDobra,
  fcKarvonen,
  fcMaxTanaka,
  formatarPace,
  imc,
  massas,
  medidasParaVarios,
  paceMinPorKm,
  pesoParaMeta,
  potenciaSayers,
  protocolo,
  PONTOS_ANATOMICOS,
  PROTOCOLOS_COMPOSICAO,
  rce,
  rcq,
  siri,
  TESTES,
  umRmBrzycki,
  umRmEpley,
  validarFaixa,
  vo2Cooper,
  vo2Rockport,
  zonasKarvonen,
  type TabelaNormativa,
} from "./index";

describe("antropometria", () => {
  it("IMC", () => expect(imc(80, 180)).toBeCloseTo(24.6914, 4));
  it("RCQ e RCE", () => {
    expect(rcq(80, 100)).toBeCloseTo(0.8, 6);
    expect(rce(85, 170)).toBeCloseTo(0.5, 6);
  });
});

describe("conversões de densidade", () => {
  it("Siri e Brozek", () => {
    expect(siri(1.057816)).toBeCloseTo(17.9453, 3);
    expect(brozek(1.057816)).toBeCloseTo(17.8222, 3);
  });
  it("densidade 1,1 dá 0% por Siri", () => expect(siri(1.1)).toBeCloseTo(0, 6));
});

describe("massas e meta", () => {
  it("massa gorda e magra", () => {
    expect(massas(80, 20)).toEqual({ massaGordaKg: 16, massaMagraKg: 64 });
  });
  it("peso para a meta de %G", () => {
    expect(pesoParaMeta(64, 15)).toBeCloseTo(75.2941, 4);
    expect(() => pesoParaMeta(64, 0)).toThrow();
  });
});

describe("Jackson & Pollock", () => {
  const base = { idade: 30, massa: 80, estatura: 180 } as const;

  it("3 dobras, homem: S = 60 mm, 30 anos", () => {
    const r = calcularComposicao(protocolo("jp3"), {
      ...base,
      sexo: "masculino",
      dobras: { peitoral: 15, abdominal: 25, coxa: 20 },
    });
    expect(r.soma).toBe(60);
    expect(r.densidade).toBeCloseTo(1.057816, 6);
    expect(r.percentualGordura).toBeCloseTo(17.9453, 3);
    expect(r.massaGordaKg + r.massaMagraKg).toBeCloseTo(80, 9);
    expect(r.conversao).toBe("siri");
  });

  it("3 dobras, homem, conversão por Brozek", () => {
    const r = calcularComposicao(
      protocolo("jp3"),
      { ...base, sexo: "masculino", dobras: { peitoral: 15, abdominal: 25, coxa: 20 } },
      "brozek",
    );
    expect(r.percentualGordura).toBeCloseTo(17.8222, 3);
  });

  it("3 dobras, mulher: S = 70 mm, 25 anos", () => {
    const r = calcularComposicao(protocolo("jp3"), {
      ...base,
      idade: 25,
      sexo: "feminino",
      dobras: { triceps: 20, suprailiaca: 22, coxa: 28 },
    });
    expect(r.densidade).toBeCloseTo(1.0377791, 6);
    expect(r.percentualGordura).toBeCloseTo(26.9801, 3);
  });

  it("7 dobras, homem: S = 120 mm, 40 anos", () => {
    const r = calcularComposicao(protocolo("jp7"), {
      ...base,
      idade: 40,
      sexo: "masculino",
      dobras: { triceps: 15, subescapular: 20, peitoral: 12, axilar_media: 15, suprailiaca: 20, abdominal: 25, coxa: 13 },
    });
    expect(r.densidade).toBeCloseTo(1.0561908, 6);
    expect(r.percentualGordura).toBeCloseTo(18.6653, 3);
  });

  it("7 dobras, mulher: S = 150 mm, 35 anos", () => {
    const r = calcularComposicao(protocolo("jp7"), {
      ...base,
      idade: 35,
      sexo: "feminino",
      dobras: { triceps: 25, subescapular: 20, peitoral: 15, axilar_media: 18, suprailiaca: 22, abdominal: 30, coxa: 20 },
    });
    expect(r.densidade).toBeCloseTo(1.0346537, 6);
    expect(r.percentualGordura).toBeCloseTo(28.4209, 3);
  });

  it("avisa quando a idade está fora da população do protocolo", () => {
    const r = calcularComposicao(protocolo("jp3"), {
      ...base,
      idade: 70,
      sexo: "masculino",
      dobras: { peitoral: 15, abdominal: 25, coxa: 20 },
    });
    expect(r.avisos.join(" ")).toMatch(/fora da faixa/);
  });

  it("aponta as medidas que faltam", () => {
    expect(() =>
      calcularComposicao(protocolo("jp3"), { ...base, sexo: "masculino", dobras: { peitoral: 15 } }),
    ).toThrow(/abdominal, coxa/);
  });
});

describe("outros protocolos de composição", () => {
  it("Durnin & Womersley escolhe os coeficientes pela faixa etária", () => {
    const r = calcularComposicao(protocolo("durnin_womersley4"), {
      sexo: "masculino",
      idade: 25,
      massa: 75,
      estatura: 178,
      dobras: { biceps: 5, triceps: 10, subescapular: 12, suprailiaca: 13 },
    });
    expect(r.expressao).toBe("1.1631 - 0.0632*log10(S)");
    expect(r.densidade).toBeCloseTo(1.06184981, 7);
    expect(r.percentualGordura).toBeCloseTo(16.1676, 3);
  });

  it("Petroski, homem: coeficientes conferidos em fonte secundária", () => {
    const r = calcularComposicao(protocolo("petroski4"), {
      sexo: "masculino",
      idade: 30,
      massa: 75,
      estatura: 178,
      dobras: { subescapular: 12, triceps: 10, suprailiaca: 15, panturrilha_medial: 13 },
    });
    expect(r.densidade).toBeCloseTo(1.05943983, 7);
  });

  it("Petroski, mulher (v2): Σ4 = subescapular, tríceps, supra-ilíaca e panturrilha, com idade, massa e estatura", () => {
    const p = protocolo("petroski4");
    expect(p.versao).toBe(2);
    const r = calcularComposicao(p, {
      sexo: "feminino",
      idade: 30,
      massa: 62,
      estatura: 165,
      dobras: { subescapular: 12, triceps: 18, suprailiaca: 16, panturrilha_medial: 14, axilar_media: 99, coxa: 99 },
    });
    expect(r.soma).toBe(60);
    expect(r.densidade).toBeCloseTo(1.04506358, 7);
    expect(r.percentualGordura).toBeCloseTo(23.6554, 3);
  });

  it("Faulkner é a versão 2 (aviso para mulheres)", () => expect(protocolo("faulkner4").versao).toBe(2));

  it("Yuhasz (v2) soma a supraespinhal, não a supra-ilíaca", () => {
    const p = protocolo("yuhasz6");
    expect(p.versao).toBe(2);
    const dobras = { triceps: 10, subescapular: 12, supraespinhal: 9, abdominal: 15, coxa: 14, panturrilha_medial: 8, suprailiaca: 50 };
    const h = calcularComposicao(p, { sexo: "masculino", idade: 25, massa: 75, estatura: 178, dobras });
    const m = calcularComposicao(p, { sexo: "feminino", idade: 25, massa: 60, estatura: 165, dobras });
    expect(h.soma).toBe(68);
    expect(h.percentualGordura).toBeCloseTo(9.7318, 4);
    expect(m.percentualGordura).toBeCloseTo(14.1064, 4);
  });

  it("Faulkner em mulher calcula, mas avisa que a equação veio de dados masculinos", () => {
    const entrada = { idade: 30, massa: 60, estatura: 165, dobras: { triceps: 10, subescapular: 12, suprailiaca: 15, abdominal: 18 } };
    const h = calcularComposicao(protocolo("faulkner4"), { ...entrada, sexo: "masculino" });
    const m = calcularComposicao(protocolo("faulkner4"), { ...entrada, sexo: "feminino" });
    expect(h.percentualGordura).toBeCloseTo(14.198, 3);
    expect(h.avisos).toEqual([]);
    expect(m.avisos.join(" ")).toMatch(/dados de homens/);
  });

  it("mensagem de dado ausente usa o nome da medida, para o profissional saber o que preencher", () => {
    expect(() =>
      calcularComposicao(protocolo("petroski4"), { sexo: "masculino", idade: 30, massa: 75, estatura: 178, dobras: { triceps: 10 } }),
    ).toThrow(/Preencha: Subescapular, Supra/);
  });

  it("todo ponto de dobra usado por um protocolo tem descrição anatômica", () => {
    for (const p of PROTOCOLOS_COMPOSICAO)
      for (const v of p.variantes) for (const d of v.dobrasSomadas) expect(PONTOS_ANATOMICOS[d].local.length).toBeGreaterThan(20);
  });

  it("Penroe, Nelson & Fisher não calcula enquanto a equação não for cadastrada", () => {
    expect(() =>
      calcularComposicao(protocolo("penroe_nelson_fisher"), {
        sexo: "feminino",
        idade: 30,
        massa: 70,
        estatura: 165,
        perimetro_abdomen: 85,
        perimetro_quadril: 100,
      }),
    ).toThrow(/ainda não cadastrada/);
  });

  it("vários protocolos na mesma avaliação: medidas comuns uma vez só, resultados lado a lado", () => {
    const medidas = medidasParaVarios(["jp3", "jp7"], "masculino", 30);
    expect(medidas.filter((m) => m === "peitoral")).toHaveLength(1);
    expect(medidas).toEqual(
      expect.arrayContaining(["peitoral", "abdominal", "coxa", "triceps", "subescapular", "axilar_media", "suprailiaca", "idade"]),
    );
    const resultados = calcularVarios(["jp3", "jp7", "penroe_nelson_fisher"], {
      sexo: "masculino",
      idade: 40,
      massa: 80,
      estatura: 180,
      dobras: { triceps: 15, subescapular: 20, peitoral: 12, axilar_media: 15, suprailiaca: 20, abdominal: 25, coxa: 13 },
    });
    expect(resultados.map((r) => r.codigo)).toEqual(["jp3", "jp7", "penroe_nelson_fisher"]);
    expect(resultados[0]!.resultado).toBeDefined();
    expect(resultados[1]!.resultado!.percentualGordura).toBeCloseTo(18.6653, 3);
    expect(resultados[2]!.erro).toMatch(/ainda não cadastrada/);
  });

  it("todas as expressões cadastradas compilam e citam referência", () => {
    for (const p of PROTOCOLOS_COMPOSICAO) {
      expect(p.referencia.length).toBeGreaterThan(5);
      for (const v of p.variantes) if (v.expressao) expect(() => compilar(v.expressao!)).not.toThrow();
    }
  });

  it("só os protocolos do Anexo A.5 estão marcados como conferidos", () => {
    const conferidos = PROTOCOLOS_COMPOSICAO.filter((p) => p.status === "conferido_com_documento").map((p) => p.codigo);
    expect(conferidos.sort()).toEqual(["jp3", "jp7"]);
  });
});

describe("cardiorrespiratório", () => {
  it("Cooper: 2.400 m", () => expect(vo2Cooper(2400)).toBeCloseTo(42.3675, 4));
  it("Rockport: homem, 70 kg, 40 anos, 15 min, FC 130", () => {
    expect(
      vo2Rockport({ massaKg: 70, idade: 40, sexo: "masculino", tempoMin: 15, fcFinal: 130 }),
    ).toBeCloseTo(42.474, 3);
  });
  it("Tanaka e Karvonen", () => {
    expect(fcMaxTanaka(40)).toBe(180);
    expect(fcKarvonen(60, 180, 0.7)).toBeCloseTo(144, 9);
    const z = zonasKarvonen(60, 180);
    expect(z).toHaveLength(5);
    expect(z[0]).toMatchObject({ fcMin: 120, fcMax: 132 });
    expect(z[4]).toMatchObject({ fcMin: 168, fcMax: 180 });
  });
});

describe("força e potência", () => {
  it("1RM por Brzycki e Epley", () => {
    expect(umRmBrzycki(100, 5)).toBeCloseTo(112.5113, 4);
    expect(umRmEpley(100, 5)).toBeCloseTo(116.6667, 4);
    expect(umRmBrzycki(100, 1)).toBeCloseTo(100, 9);
  });
  it("1RM recusa mais de 10 repetições", () => {
    expect(() => umRmBrzycki(100, 11)).toThrow();
    expect(() => umRmEpley(100, 0)).toThrow();
  });
  it("potência de Sayers", () => expect(potenciaSayers(40, 80)).toBeCloseTo(3997, 9));
});

describe("pace", () => {
  it("calcula e formata o pace", () => {
    expect(paceMinPorKm(10, 50)).toBe(5);
    expect(formatarPace(5.5)).toBe("5:30 /km");
    expect(formatarPace(4.999)).toBe("5:00 /km");
  });
});

describe("medidas repetidas", () => {
  it("dobra usa a mediana e avisa diferença acima de 2 mm", () => {
    expect(consolidarDobra([10, 11, 10.5])).toEqual({ valor: 10.5, amplitude: 1, alerta: false });
    expect(consolidarDobra([10, 12.5, 11]).alerta).toBe(true);
    expect(consolidarDobra([10, 12, 11]).alerta).toBe(false);
  });
  it("regras de resultado", () => {
    expect(consolidar([30, 32, 31], "melhor_maior")).toBe(32);
    expect(consolidar([4.2, 4.1], "melhor_menor")).toBe(4.1);
    expect(consolidar([120, 130], "media")).toBe(125);
  });
  it("valor fora da faixa fisiológica pede confirmação", () => {
    const v = validarFaixa(250, { min: 30, max: 120 }, "FC de repouso", "bpm");
    expect(v.ok).toBe(false);
    expect(validarFaixa(62, { min: 30, max: 120 }, "FC de repouso", "bpm").ok).toBe(true);
  });
});

describe("as expressões do catálogo batem com as funções tipadas", () => {
  const vars = {
    massa: 80,
    estatura: 180,
    idade: 40,
    sexo_masculino: 1,
    perimetro_cintura: 85,
    perimetro_quadril: 100,
    rm_carga: 100,
    rm_reps: 5,
    salto_vertical: 40,
    cooper_distancia: 2400,
    rockport_tempo: 15,
    rockport_fc: 130,
  };
  const esperado: Record<string, number> = {
    imc: imc(80, 180),
    rcq: rcq(85, 100),
    rce: rce(85, 180),
    rm_brzycki: umRmBrzycki(100, 5),
    rm_epley: umRmEpley(100, 5),
    potencia_sayers: potenciaSayers(40, 80),
    vo2_cooper: vo2Cooper(2400),
    vo2_rockport: vo2Rockport({ massaKg: 80, idade: 40, sexo: "masculino", tempoMin: 15, fcFinal: 130 }),
    fc_max_estimada: fcMaxTanaka(40),
  };
  for (const t of TESTES) {
    for (const d of t.derivadas ?? []) {
      if (!(d.codigo in esperado)) continue;
      it(d.codigo, () => expect(compilar(d.expressao).avaliar(vars)).toBeCloseTo(esperado[d.codigo]!, 9));
    }
  }
});

describe("catálogo e baterias", () => {
  it("toda bateria usa testes e protocolos existentes", () => {
    const testes = new Set(TESTES.map((t) => t.codigo));
    const protocolos = new Set(PROTOCOLOS_COMPOSICAO.map((p) => p.codigo));
    for (const b of BATERIAS) {
      for (const t of b.testes) expect(testes.has(t), `${b.codigo}: ${t}`).toBe(true);
      for (const p of b.protocolosComposicao) expect(protocolos.has(p)).toBe(true);
    }
  });
  it("as cinco baterias do A.6 existem", () => {
    expect(BATERIAS.map((b) => b.codigo)).toEqual(["iniciante", "hipertrofia", "corredor", "atleta_potencia", "idoso"]);
  });
  it("Cooper, 1RM, sprints e saltos são testes máximos", () => {
    const maximos = TESTES.filter((t) => t.maximo).map((t) => t.codigo);
    expect(maximos).toEqual(
      expect.arrayContaining(["cooper", "rm_estimado", "sprint_10m", "sprint_20m", "sprint_30m", "salto_vertical", "salto_horizontal"]),
    );
  });
  it("códigos de teste são únicos", () => {
    const codigos = TESTES.map((t) => t.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });
});

describe("classificação normativa", () => {
  const tabela: TabelaNormativa = {
    codigo: "exemplo",
    indicador: "imc",
    fonte: "Tabela FICTÍCIA de teste",
    aprovadaPor: null,
    faixas: [
      { sexo: "ambos", idadeMin: 18, idadeMax: 120, de: null, ate: 25, rotulo: "A" },
      { sexo: "ambos", idadeMin: 18, idadeMax: 120, de: 25, ate: null, rotulo: "B" },
    ],
  };
  it("sem aprovação, não classifica", () => expect(classificar(24, tabela, "feminino", 30)).toBeNull());
  it("com aprovação, classifica e cita a fonte", () => {
    expect(classificar(24, { ...tabela, aprovadaPor: "rt" }, "feminino", 30)).toEqual({ rotulo: "A", fonte: "Tabela FICTÍCIA de teste" });
    expect(classificar(25, { ...tabela, aprovadaPor: "rt" }, "feminino", 30)?.rotulo).toBe("B");
  });
});
