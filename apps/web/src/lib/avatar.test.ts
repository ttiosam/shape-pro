import { describe, expect, it } from "vitest";
import { caminhoAvatar, iniciais, recorteQuadrado } from "./avatar";

describe("foto de perfil", () => {
  it("recorta o centro da imagem", () => {
    expect(recorteQuadrado(1200, 800)).toEqual({ x: 200, y: 0, lado: 800 });
    expect(recorteQuadrado(600, 900)).toEqual({ x: 0, y: 150, lado: 600 });
  });
  it("gera caminho na pasta do usuário", () => {
    expect(caminhoAvatar("abc", 42)).toBe("abc/42.jpg");
  });
  it("monta as iniciais", () => {
    expect(iniciais("Mariana Costa Lima")).toBe("ML");
    expect(iniciais(" ana ")).toBe("A");
    expect(iniciais("")).toBe("?");
  });
});
