import { describe, expect, it } from "vitest";
import { andamento, chamadaDoProduto, diaCurto, doCampo, idYoutube, paraCampo, proporcaoCerta, recorteCentral, type ProdutoTemporada } from "./temporadas";

const p = (x: Partial<ProdutoTemporada> = {}): ProdutoTemporada => ({
  id: "1", nome: "Camisa", descricao: null, foto_path: null, preco_centavos: 100, abre_geral: null, abre_para_mim: "2027-02-04T10:00:00-03:00",
  aberto: false, horas_reserva: 48, acessos: [], tamanhos: [{ tamanho: "M", tem: true }], pre_save: null, retiradas: 0, pode_reservar_mais: true, reservas: [], ...x,
});

describe("temporadas", () => {
  it("lê os formatos de link do YouTube", () => {
    for (const l of ["https://www.youtube.com/watch?v=abcdefghijk", "https://youtu.be/abcdefghijk?si=1", "https://youtube.com/shorts/abcdefghijk", "https://www.youtube.com/watch?t=3&v=abcdefghijk"])
      expect(idYoutube(l)).toBe("abcdefghijk");
    expect(idYoutube("https://exemplo.com/abcdefghijk")).toBeNull();
  });
  it("conta as semanas da temporada", () => {
    const t = { inicio: "2027-01-01", fim: "2027-03-31" };
    expect(andamento({ ...t, hoje: "2027-01-12" })).toMatchObject({ semana: 2, semanas: 13, comecou: true, acabou: false });
    expect(andamento({ ...t, hoje: "2026-12-26" })).toMatchObject({ semana: 1, fracao: 0, comecou: false });
    expect(andamento({ ...t, hoje: "2027-04-01" })).toMatchObject({ semana: 13, fracao: 1, acabou: true });
  });
  it("diz quando abre, no dia de Brasília", () => {
    expect(chamadaDoProduto(p(), "2027-01-12")).toBe("abre para você em 23 dias");
    expect(chamadaDoProduto(p({ abre_para_mim: "2027-02-04T23:30:00-03:00" }), "2027-02-04")).toBe("abre para você hoje");
    expect(chamadaDoProduto(p({ aberto: true }), "2027-02-04")).toBe("aberto para você");
    expect(chamadaDoProduto(p({ aberto: true, tamanhos: [{ tamanho: "M", tem: false }] }), "2027-02-04")).toBe("esgotado");
    expect(chamadaDoProduto(p({ abre_para_mim: null }), "2027-01-12")).toBe("faça o pré-save");
  });
  it("campo de data e hora vai e volta no horário de Brasília", () => {
    expect(paraCampo("2027-02-08T13:00:00Z")).toBe("2027-02-08T10:00");
    expect(doCampo("2027-02-08T10:00")).toBe("2027-02-08T10:00:00-03:00");
    expect(doCampo("")).toBeNull();
    expect(diaCurto("2027-02-08T01:00:00Z")).toBe("7 fev");
  });
  it("confere a proporção e recorta no centro", () => {
    expect(proporcaoCerta("banner", 2160, 1440)).toBe(true);
    expect(proporcaoCerta("banner", 1080, 1080)).toBe(false);
    expect(recorteCentral("foto", 1000, 600)).toEqual({ x: 200, y: 0, largura: 600, altura: 600 });
  });
});
