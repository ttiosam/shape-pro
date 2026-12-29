import { describe, expect, it } from "vitest";
import { arrastar, chamada, ENQUADRAMENTO_INICIAL, lerPeso, quebrarLinhas, recorteDaFoto } from "./antes-depois";

describe("textos do antes e depois", () => {
  it("diz quanto ganhou ou perdeu", () => {
    expect(chamada(72, 80.5, { quantidade: 12, unidade: "semanas" })).toEqual({ linha: "Ganhei 8,5 kg", detalhe: "em 12 semanas" });
    expect(chamada(90.3, 82.1, { quantidade: 1, unidade: "meses" })).toEqual({ linha: "Perdi 8,2 kg", detalhe: "em 1 mês" });
  });
  it("sem os dois pesos, ou com peso igual, fala só em evolução", () => {
    expect(chamada(72, null, null)).toEqual({ linha: "Minha evolução", detalhe: null });
    expect(chamada(72, 72, null).linha).toBe("Minha evolução");
  });
  it("no resultado de um cliente, fala em terceira pessoa", () => {
    expect(chamada(72, 80.5, null, true).linha).toBe("Ganhou 8,5 kg");
    expect(chamada(90, 82, null, true).linha).toBe("Perdeu 8 kg");
    expect(chamada(null, null, null, true).linha).toBe("Antes e depois");
  });
  it("lê o peso com vírgula e recusa o que não faz sentido", () => {
    expect(lerPeso("72,5")).toBe(72.5);
    expect(["", "abc", "7", "725", "72kg"].map(lerPeso)).toEqual([null, null, null, null, null]);
  });
  it("quebra a descrição e corta com reticências", () => {
    const cabe = (t: string) => t.length <= 10;
    expect(quebrarLinhas("treino e constância", cabe, 2)).toEqual(["treino e", "constância"]);
    expect(quebrarLinhas("um dois tres quatro cinco", cabe, 2)).toEqual(["um dois", "tres…"]);
  });
});

describe("enquadramento", () => {
  const foto = { largura: 1000, altura: 1000 };
  const moldura = { largura: 100, altura: 200 };
  it("preenche a moldura pelo centro", () => {
    expect(recorteDaFoto(foto, moldura, ENQUADRAMENTO_INICIAL)).toMatchObject({ x: 250, y: 0, largura: 500, altura: 1000 });
  });
  it("arrastar segue o dedo e para na borda", () => {
    const e = arrastar(foto, moldura, ENQUADRAMENTO_INICIAL, 10, 50);
    expect(recorteDaFoto(foto, moldura, e)).toMatchObject({ x: 200, y: 0 });
    expect(arrastar(foto, moldura, ENQUADRAMENTO_INICIAL, 9999, 0).x).toBe(-1);
  });
});
