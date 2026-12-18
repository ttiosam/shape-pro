import { describe, expect, it } from "vitest";
import { agruparArquivos, casarArquivo, nomeDoArquivo, nomeMusculo } from "./animacoes";

const catalogo = [
  { id: "1", nome: "Tríceps testa", nomes_alternativos: ["EZ Barbell Lying Triceps Extension", "Skull Crusher"] },
  { id: "2", nome: "Supino reto com barra", nomes_alternativos: ["Barbell Bench Press"] },
  { id: "3", nome: "Supino inclinado com barra", nomes_alternativos: ["Barbell Incline Bench Press"] },
  { id: "4", nome: "Leg press 45°", nomes_alternativos: ["Leg Press"] },
];

describe("animações", () => {
  it("lê o nome do exercício no arquivo, sem tema nem tamanho", () => {
    expect(nomeDoArquivo("pack/EZ-Barbell_Lying-Triceps-Extension_dark_640x640.mp4")).toBe("ez barbell lying triceps extension");
    expect(nomeDoArquivo("Tríceps Testa.gif")).toBe("triceps testa");
  });

  it("casa por nome, nome alternativo ou palavras quase iguais", () => {
    expect(casarArquivo("triceps-testa.mp4", catalogo)?.id).toBe("1");
    expect(casarArquivo("skull_crusher-light.mp4", catalogo)?.id).toBe("1");
    expect(casarArquivo("barbell-bench-press.mp4", catalogo)?.id).toBe("2");
    expect(casarArquivo("barbell-incline-bench-press.mp4", catalogo)?.id).toBe("3");
    expect(casarArquivo("leg-press-45.mp4", catalogo)?.id).toBe("4");
    expect(casarArquivo("kettlebell-windmill.mp4", catalogo)).toBeNull();
  });

  it("agrupa animação e capa e prefere vídeo a GIF", () => {
    expect(agruparArquivos(["a/leg-press.gif", "a/leg-press.mp4", "a/leg-press.jpg", "a/leg-press.json", "a/solta.png"])).toEqual([
      { base: "leg press", animacao: "a/leg-press.mp4", capa: "a/leg-press.jpg" },
    ]);
  });

  it("dá nome aos músculos", () => {
    expect(nomeMusculo("isquiotibiais")).toBe("Posteriores de coxa");
    expect(nomeMusculo("novo")).toBe("novo");
  });
});
