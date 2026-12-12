import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/chat-acoes", () => ({ lerMensagens: vi.fn(), enviarMensagem: vi.fn() }));

const { Chat } = await import("./Chat");
const { ListaAgenda } = await import("./ListaAgenda");
const { RelatorioTreino } = await import("./RelatorioTreino");
const { Feedback } = await import("@/app/app/treino/[treinoId]/Feedback");

describe("acompanhamento", () => {
  it("relatório mostra séries, troca e feedback com dor", () => {
    const html = renderToStaticMarkup(
      <RelatorioTreino
        r={{
          id: "x",
          aluno_id: "a",
          aluno_nome: "Ana",
          treino_nome: "A",
          programa_nome: "Hipertrofia",
          iniciada_em: "2026-12-12T12:00:00Z",
          concluida_em: "2026-12-12T13:00:00Z",
          duracao_s: 3600,
          exercicios: [
            {
              id: "e1",
              nome: "Supino",
              series_prescritas: 3,
              repeticoes: "10",
              carga_prescrita: 40,
              series: [{ serie: 1, repeticoes: 10, carga_kg: 40, trocou: true, exercicio_nome: "Supino máquina" }],
            },
            { id: "e2", nome: "Remada", series_prescritas: 3, repeticoes: "10", carga_prescrita: null, series: [] },
          ],
          feedback: { borg: 7, dor_local: "Ombro", dor_intensidade: 3, nao_fez: ["e2"], comentario: null, criado_em: "2026-12-12T13:00:00Z" },
        }}
      />,
    );
    expect(html).toContain("1 de 6 séries");
    expect(html).toContain("400 kg de volume");
    expect(html).toContain("trocou por Supino máquina");
    expect(html).toContain("Ombro, intensidade 3 de 10");
    expect(html).toContain("Não conseguiu fazer");
  });

  it("agenda agrupa por dia e mostra reavaliação a agendar", () => {
    const html = renderToStaticMarkup(
      <ListaAgenda
        mostrar="aluno"
        eventos={[
          { id: "1", tipo: "atendimento", aluno_id: "a", aluno_nome: "Ana", profissional_nome: "Prof", titulo: null, inicio: "2026-12-20T13:00:00Z", fim: null, local: "Loja Centro", link: null, status: "agendado", observacoes: null, previsto: false },
          { id: null, tipo: "reavaliacao", aluno_id: "b", aluno_nome: "Bia", profissional_nome: "Prof", titulo: null, inicio: "2026-12-21T12:00:00Z", fim: null, local: null, link: null, status: "previsto", observacoes: null, previsto: true },
        ]}
      />,
    );
    expect(html).toContain("10:00</strong> · Atendimento · Ana");
    expect(html).toContain("a agendar</strong> · Reavaliação · Bia");
  });

  it("chat sem plano mostra o aviso e não oferece envio", () => {
    const html = renderToStaticMarkup(
      <Chat conversa="c" liberado={false} iniciais={[{ id: "m", texto: "Oi", criada_em: "2026-12-12T12:00:00Z", lida_em: null, minha: true }]} avisoBloqueio="Só no Performance" />,
    );
    expect(html).toContain("Só no Performance");
    expect(html).not.toContain("Enviar");
    expect(html).toContain("msg minha");
  });

  it("feedback oferece a escala de 0 a 10 e os exercícios", () => {
    const html = renderToStaticMarkup(<Feedback exercicios={[{ id: "e1", nome: "Supino" }]} onEnviar={async () => ({})} />);
    expect(html.match(/aria-pressed/g)).toHaveLength(11);
    expect(html).toContain("Supino");
  });
});
