import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./acoes", () => ({
  iniciarExecucao: vi.fn(),
  registrarSerie: vi.fn(),
  desfazerSerie: vi.fn(),
  concluirExecucao: vi.fn(),
  registrarFeedback: vi.fn(),
}));

const { Descanso, Execucao } = await import("./Execucao");
const { Midia } = await import("../Midia");

describe("execução do treino", () => {
  it("descanso mostra o tempo restante e o total", () => {
    const html = renderToStaticMarkup(<Descanso fim={Date.now() + 90_000} total={90} onFechar={() => {}} />);
    expect(html).toContain("1:30");
    expect(html).toContain("Pular");
  });

  it("mídia escolhe vídeo ou imagem pela extensão", () => {
    expect(renderToStaticMarkup(<Midia url="https://x/a.mp4" nome="Agachamento" />)).toContain("<video");
    expect(renderToStaticMarkup(<Midia url="https://x/a.gif" nome="Agachamento" />)).toContain('alt="Demonstração: Agachamento"');
    expect(renderToStaticMarkup(<Midia url={null} nome="Agachamento" />)).toBe("");
  });

  it("antes de ler o aparelho, a execução só mostra carregando", () => {
    const html = renderToStaticMarkup(<Execucao treino={{ id: "t", nome: "A", dias_semana: [], observacoes: null, exercicios: [] }} />);
    expect(html).toContain("Carregando");
  });
});
