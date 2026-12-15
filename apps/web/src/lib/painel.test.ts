import { describe, expect, it } from "vitest";
import { fraseDaSemana, passosDoComeco, saudacao, semanaAtual } from "./painel";

describe("painel do início", () => {
  it("monta a semana de segunda a domingo", () => {
    const s = semanaAtual("2026-12-15", ["2026-12-14"]); // terça
    expect(s.map((d) => d.dia)).toEqual([14, 15, 16, 17, 18, 19, 20]);
    expect(s[0]).toMatchObject({ sigla: "seg", feito: true, hoje: false });
    expect(s[1]).toMatchObject({ hoje: true, futuro: false });
    expect(s[2]!.futuro).toBe(true);
  });

  it("domingo fecha a semana", () => {
    expect(semanaAtual("2026-12-20", [])[6]).toMatchObject({ dia: 20, hoje: true });
  });

  it("indica o próximo passo do começo", () => {
    const p = passosDoComeco({ tem_foto: true, tem_anamnese: false, tem_avaliacao: false, tem_treino: false });
    expect(p.find((x) => !x.feito)?.chave).toBe("anamnese");
  });

  it("incentiva conforme a meta", () => {
    expect(fraseDaSemana(1, 3, 0)).toBe("Faltam 2 treinos para bater a meta da semana.");
    expect(fraseDaSemana(2, 3, 4)).toBe("Falta 1 treino para manter a sequência.");
    expect(fraseDaSemana(3, 3, 5)).toBe("Meta batida! 5 semanas seguidas.");
    expect(saudacao(20)).toBe("Boa noite");
  });
});
