import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("./acoes", () => ({
  iniciarExecucao: vi.fn(),
  registrarSerie: vi.fn(),
  desfazerSerie: vi.fn(),
  concluirExecucao: vi.fn(),
  registrarFeedback: vi.fn(),
}));

const { Descanso, Execucao, Palco, relogio } = await import("./Execucao");
const { Midia } = await import("../Midia");
const { Animacao, Musculos } = await import("../Animacao");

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

  it("animação em loop, sem som e sem controles; cai na mídia própria ou no aviso", () => {
    const v = renderToStaticMarkup(<Animacao url="https://x/a.mp4" capa="https://x/a.jpg" nome="Tríceps testa" />);
    expect(v).toContain("<video");
    expect(v).toContain("loop");
    expect(v).toContain('poster="https://x/a.jpg"');
    expect(v).not.toContain("controls");
    expect(renderToStaticMarkup(<Animacao url={null} midia="https://x/b.gif" nome="Prancha" />)).toContain('src="https://x/b.gif"');
    expect(renderToStaticMarkup(<Animacao url={null} nome="Prancha" />)).toContain("Animação em breve");
    expect(renderToStaticMarkup(<Musculos principais={["triceps"]} secundarios={["deltoide_anterior"]} />)).toContain("Ombro (frente)");
  });

  it("palco mostra tempo, nome, posição e controles", () => {
    const ex = { nome: "Tríceps testa", grupo: "triceps", equipamento: "barra", instrucoes: null, midia_path: null, animacao_url: "https://x/a.mp4", musculos: ["triceps"] };
    const html = renderToStaticMarkup(
      <Palco ex={ex} posicao={5} total={7} decorrido={27} pausada={false} onAnterior={() => {}} onPausar={() => {}} onProximo={() => {}} />,
    );
    expect(html).toContain("00:27");
    expect(html).toContain("Exercício 5/7");
    expect(html).toContain('aria-label="Pausar animação"');
    expect(html).toContain("Tríceps");
    expect(relogio(3729)).toBe("1:02:09");
  });

  it("antes de ler o aparelho, a execução só mostra carregando", () => {
    const html = renderToStaticMarkup(<Execucao treino={{ id: "t", nome: "A", dias_semana: [], observacoes: null, exercicios: [] }} />);
    expect(html).toContain("Carregando");
  });
});
