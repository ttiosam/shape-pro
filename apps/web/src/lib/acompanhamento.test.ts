import { describe, expect, it } from "vitest";
import { agruparPorDia, chaveVapid, dataHoraBrasilia, diaBrasilia, payloadPush, rotuloDia } from "./acompanhamento";

describe("agenda", () => {
  it("converte data e hora de Brasília", () => {
    expect(dataHoraBrasilia("2026-12-20", "10:30")).toBe("2026-12-20T13:30:00.000Z");
    expect(dataHoraBrasilia("20/12/2026", "10:30")).toBeNull();
  });

  it("agrupa por dia no fuso de Brasília", () => {
    const g = agruparPorDia([
      { inicio: "2026-12-21T01:00:00Z", id: "b" }, // 20/12 às 22h em Brasília
      { inicio: "2026-12-20T12:00:00Z", id: "a" },
      { inicio: "2026-12-21T12:00:00Z", id: "c" },
    ]);
    expect(g.map((x) => [x.dia, x.eventos.map((e) => e.id)])).toEqual([
      ["2026-12-20", ["a", "b"]],
      ["2026-12-21", ["c"]],
    ]);
    expect(diaBrasilia("2026-12-21T02:59:00Z")).toBe("2026-12-20");
  });

  it("rotula hoje e amanhã", () => {
    expect(rotuloDia("2026-12-20", "2026-12-20")).toBe("Hoje");
    expect(rotuloDia("2026-12-21", "2026-12-20")).toBe("Amanhã");
    expect(rotuloDia("2026-12-25", "2026-12-20")).toMatch(/sexta/);
  });
});

describe("push", () => {
  it("só leva título, texto e link interno", () => {
    expect(JSON.parse(payloadPush({ titulo: "Oi", corpo: null, link: "https://fora" }))).toEqual({
      titulo: "Oi",
      corpo: "",
      link: "/app/notificacoes",
    });
  });

  it("decodifica a chave VAPID", () => {
    expect(Array.from(chaveVapid("AQID_w"))).toEqual([1, 2, 3, 255]);
  });
});
