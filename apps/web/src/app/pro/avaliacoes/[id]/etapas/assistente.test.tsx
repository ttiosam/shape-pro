import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PROTOCOLOS_COMPOSICAO, TESTES } from "@shape/protocolos";
import { ordenarProtocolosDobras } from "@/lib/avaliacao-fisica";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("../acoes", () => {
  const ok = async () => ({});
  return { assinar: ok, removerFoto: ok, salvarConfigComposicao: ok, salvarDadosBasicos: ok, salvarObservacoes: ok, salvarPostural: ok, salvarTeste: ok };
});
vi.mock("../fotos", () => ({ enviarFoto: async () => ({}) }));
vi.mock("@/lib/supabase/browser", () => ({ supabaseNavegador: () => ({}) }));

const { Assistente } = await import("./Assistente");

const testes = TESTES.filter((t) => ["antropometria", "dobras_cutaneas", "bioimpedancia"].includes(t.codigo)).map((t) => ({
  codigo: t.codigo,
  nome: t.nome,
  bloco: t.bloco,
  objetivo: t.objetivo,
  instrucoes: t.instrucoes,
  materiais: t.materiais,
  campos: t.campos,
  derivadas: t.derivadas ?? [],
  maximo: t.maximo,
  exige_experiencia: false,
  borg_ao_final: false,
  versao: 1,
}));
const protocolos = PROTOCOLOS_COMPOSICAO.filter((p) => ["jp3", "petroski4"].includes(p.codigo)).map((p) => ({ ...p, observacao: p.observacao ?? null }));

const resposta = (teste_codigo: string, campo_codigo: string, valor: number, lado = "", tentativa = 1) => ({
  teste_codigo,
  campo_codigo,
  lado,
  tentativa,
  valor,
  fora_da_faixa_confirmado: false,
});

const avaliacao = {
  id: "av1",
  aluno_id: "al1",
  aluno_nome: "Aluna Teste",
  status: "rascunho" as const,
  versao: 1,
  versao_anterior_id: null,
  motivo_correcao: null,
  bateria_codigo: null,
  anamnese_envio_id: null,
  protocolos_composicao: ["petroski4"],
  conversao_densidade: "siri" as const,
  meta_percentual_gordura: null,
  anamnese: {},
  sexo: "feminino" as const,
  idade: 30,
  assinatura_nome: null,
  assinatura_cref: null,
  assinada_em: null,
  respostas: [
    resposta("antropometria", "massa", 62),
    resposta("antropometria", "estatura", 165),
    resposta("antropometria", "perimetro_cintura", 70),
    resposta("antropometria", "perimetro_quadril", 98),
    resposta("antropometria", "perimetro_braco_relaxado", 27, "D"),
    ...[12, 18, 16, 14].flatMap((v, i) =>
      [1, 2, 3].map((t) => resposta("dobras_cutaneas", ["subescapular", "triceps", "suprailiaca", "panturrilha_medial"][i]!, v, "", t)),
    ),
  ],
  resultados: [],
  alertas: [],
  postural: {},
  fotos: [],
  consentimento_fotos: true,
  anexos: [],
  intervalo_reavaliacao_dias: 90,
  modelo_personalizado: null,
  realizada_em: "2026-12-16T13:00:00.000Z",
  observacoes: null,
};

// Catálogo completo de dobras: só o Petroski está aprovado neste teste.
const catalogo = ordenarProtocolosDobras(
  PROTOCOLOS_COMPOSICAO.filter((p) => p.metodo === "dobras").map((p) => ({ codigo: p.codigo, nome: p.nome, populacao: p.populacao })),
);

const render = (etapa: number) =>
  renderToStaticMarkup(
    <Assistente
      avaliacao={avaliacao}
      identificacao={{ aluno_nome: "Aluna Teste", data_nascimento: "1996-06-20", profissional_nome: "Prof", profissional_cref: "1-G/CE" }}
      testes={testes}
      protocolos={protocolos}
      catalogoDobras={catalogo}
      anterior={null}
      etapaInicial={etapa}
    />,
  );

describe("assistente de avaliação física", () => {
  it("etapa 1: dados básicos com idade calculada na data da avaliação", () => {
    const html = render(1);
    expect(html).toContain("1. Dados básicos");
    expect(html).toContain("20/06/1996");
    expect(html).toContain("30 anos");
    expect(html).toContain("Sexo usado pelo protocolo");
  });

  it("etapa 2: escolha do protocolo, com os que aguardam o RT desabilitados", () => {
    const html = render(2);
    expect(html).toContain("2. Protocolo");
    const ordem = ["Jackson &amp; Pollock, 7 dobras", "Jackson &amp; Pollock, 3 dobras", "Faulkner, 4 dobras", "Petroski, 4 dobras", "Yuhasz, 6 dobras"].map((n) =>
      html.indexOf(n),
    );
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((x, y) => x - y)).toEqual(ordem);
    expect(html).toContain("aguardando aprovação do responsável técnico");
    expect(html).toContain("O que será medido no Petroski, 4 dobras");
    expect(html).toContain("Seguir para as dobras");
  });

  it("etapa 3: pontos anatômicos do protocolo escolhido e resultado com versão e equação", () => {
    const html = render(3);
    expect(html).toContain("3. Dobras cutâneas · Petroski, 4 dobras");
    expect(html).toContain("Pontos de medição (4)");
    expect(html).toContain("ângulo inferior da escápula");
    expect(html).toContain("Petroski, 4 dobras (versão 2)");
    expect(html).toContain("23,7%"); // Σ4 = 60 mm, 30 anos, 62 kg, 165 cm
    expect(html).toContain("Estimativa por equação");
  });

  it("etapa 3 sem protocolo pede a escolha na etapa 2", () => {
    const html = renderToStaticMarkup(
      <Assistente
        avaliacao={{ ...avaliacao, protocolos_composicao: [] }}
        identificacao={null}
        testes={testes}
        protocolos={protocolos}
        catalogoDobras={catalogo}
        anterior={null}
        etapaInicial={3}
      />,
    );
    expect(html).toContain("Escolha o protocolo na etapa 2");
    expect(html).not.toContain("Pontos de medição");
  });

  it("etapa 4: grupos A, B e C com lado direito e esquerdo", () => {
    const html = render(4);
    expect(html).toContain("A. Tronco");
    expect(html).toContain("B. Membros superiores");
    expect(html).toContain("C. Membros inferiores");
    expect(html).toContain("Braço relaxado direito");
    expect(html).toContain("Braço relaxado esquerdo");
  });

  it("etapa 5: IMC, RCQ e RCE e o aviso de massa livre de gordura ≠ massa muscular", () => {
    const html = render(5);
    expect(html).toContain("IMC");
    expect(html).toContain("Relação cintura-quadril");
    expect(html).toContain("não é a mesma coisa que massa muscular");
  });

  it("etapa 6: orientação de enquadramento e câmera", () => {
    const html = render(6);
    expect(html).toContain("mesma luz");
    expect(html).toContain("Tirar ou escolher foto");
  });

  it("etapa 7: revisão com pendências e confirmação antes de finalizar", () => {
    const html = render(7);
    expect(html).toContain("Revisão e finalização");
    expect(html).toContain("Conferi os dados com o aluno.");
    expect(html).toContain("Finalizar e assinar");
    expect(html).toContain("foto frontal");
  });
});

