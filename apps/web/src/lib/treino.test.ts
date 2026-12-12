import { describe, expect, it } from "vitest";
import {
  chaveSerie,
  progressoExecucao,
  repeticoesPadrao,
  completarBloco,
  descreverBloco,
  descreverPrescricao,
  lerRepeticoes,
  rotulosDeGrupo,
  treinoDoDia,
  validarPrograma,
  volume,
  type EstruturaPrograma,
} from "./treino";

const base = (): EstruturaPrograma => ({
  nome: "Programa",
  treinos: [{ nome: "A", dias_semana: [1], exercicios: [{ exercicio_id: "x", metodo: "tradicional", grupo: 0, series: 3, repeticoes: "8-12", descanso_s: 60 }] }],
  aerobicos: [],
});

describe("validação do programa", () => {
  it("aceita um programa correto", () => expect(validarPrograma(base(), true)).toEqual([]));
  it("aponta repetições, séries e alternativo igual", () => {
    const p = base();
    p.treinos[0]!.exercicios[0] = { ...p.treinos[0]!.exercicios[0]!, repeticoes: "muitas", series: 0, alternativo_id: "x" };
    expect(validarPrograma(p)).toEqual([
      "A, exercício 1: séries entre 1 e 20.",
      "A, exercício 1: repetições como 10, 8-12, 30s ou falha.",
      "A, exercício 1: o alternativo é o próprio exercício.",
    ]);
  });
  it("publicar exige conteúdo", () => {
    expect(validarPrograma({ nome: "Vazio", treinos: [], aerobicos: [] }, true)).toContain("Inclua ao menos um exercício ou uma planilha aeróbica.");
  });
});

describe("prescrição", () => {
  it("lê repetições", () => {
    expect(lerRepeticoes("8-12")).toEqual({ min: 8, max: 12 });
    expect(lerRepeticoes("10")).toEqual({ min: 10, max: 10 });
    expect(lerRepeticoes("30s")).toEqual({ segundos: 30 });
    expect(lerRepeticoes("falha")).toBe("falha");
    expect(lerRepeticoes("x")).toBeNull();
  });
  it("descreve", () => {
    expect(descreverPrescricao({ series: 4, repeticoes: "8-12", carga_kg: 42.5, descanso_s: 90 })).toBe("4 × 8-12 · 42,5 kg · descanso 1:30");
    expect(descreverPrescricao({ series: 3, repeticoes: "falha", carga_kg: null, descanso_s: 0 })).toBe("3 × até a falha");
  });
  it("rótulos de bi-set e volume", () => {
    expect(rotulosDeGrupo([{ grupo: 0 }, { grupo: 1 }, { grupo: 1 }, { grupo: 0 }, { grupo: 2 }, { grupo: 2 }, { grupo: 2 }])).toEqual([
      "1", "2A", "2B", "3", "4A", "4B", "4C",
    ]);
    expect(volume([{ repeticoes: 10, carga_kg: 40 }, { repeticoes: 8, carga_kg: null }])).toBe(400);
  });
});

describe("aeróbico", () => {
  it("calcula o terceiro valor e descreve", () => {
    expect(completarBloco({ tipo: "continuo", distancia_km: 5, tempo_min: 30 }).pace_texto).toBe("6:00 /km");
    expect(completarBloco({ tipo: "continuo", distancia_km: 5, pace_min_km: 6.5 }).tempo_min).toBe(32.5);
    expect(descreverBloco({ tipo: "intervalado", repeticoes: 6, distancia_km: 0.4, pace_min_km: 4.5, recuperacao_min: 1.5 })).toBe(
      "6 × · 0,4 km · 1min48s · pace 4:30 /km · recuperação 1:30",
    );
  });
});

describe("treino do dia", () => {
  const ts = [
    { id: "a", dias_semana: [1, 4] },
    { id: "b", dias_semana: [2, 5] },
  ];
  it("usa o dia da semana; sem dia marcado, o seguinte ao último feito", () => {
    expect(treinoDoDia(ts, new Date("2026-12-14T12:00:00"), null)?.id).toBe("a"); // segunda
    expect(treinoDoDia(ts, new Date("2026-12-13T12:00:00"), "a")?.id).toBe("b"); // domingo
    expect(treinoDoDia([], new Date(), null)).toBeNull();
  });
});

import { alternarSequencia, escreverPace, lerPace } from "./treino";

describe("pace e sequência", () => {
  it("lê e escreve pace", () => {
    expect(lerPace("6:30")).toBe(6.5);
    expect(lerPace("5")).toBe(5);
    expect(lerPace("6:75")).toBeNull();
    expect(escreverPace(6.5)).toBe("6:30");
    expect(escreverPace(4.999)).toBe("5:00");
  });
  it("agrupa e desagrupa exercícios em sequência", () => {
    const l = [{ grupo: 0 }, { grupo: 0 }, { grupo: 0 }, { grupo: 0 }];
    const a = alternarSequencia(l, 1, true);
    expect(a.map((e) => e.grupo)).toEqual([1, 1, 0, 0]);
    const b = alternarSequencia(a, 2, true);
    expect(b.map((e) => e.grupo)).toEqual([1, 1, 1, 0]);
    const c = alternarSequencia(b, 1, false);
    expect(c.map((e) => e.grupo)).toEqual([0, 1, 1, 0]);
  });
});

describe("execução", () => {
  it("sugere o topo da faixa e deixa tempo e falha em branco", () => {
    expect(repeticoesPadrao("8-12")).toBe(12);
    expect(repeticoesPadrao("10")).toBe(10);
    expect(repeticoesPadrao("30s")).toBeNull();
    expect(repeticoesPadrao("falha")).toBeNull();
  });

  it("conta séries feitas e volume só dos exercícios do treino", () => {
    const ex = [
      { id: "a", series: 3 },
      { id: "b", series: 2 },
    ];
    const feitas = {
      [chaveSerie("a", 1)]: { repeticoes: 10, carga_kg: 20, trocou: false },
      [chaveSerie("b", 1)]: { repeticoes: 8, carga_kg: null, trocou: true },
      [chaveSerie("x", 1)]: { repeticoes: 10, carga_kg: 100, trocou: false },
    };
    expect(progressoExecucao(ex, feitas)).toEqual({ feitas: 2, total: 5, volume_kg: 200 });
  });
});
