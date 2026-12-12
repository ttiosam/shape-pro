import { describe, expect, it } from "vitest";
import { TESTES } from "@shape/protocolos";
import { montarResumo, montarSeries, type AvaliacaoParaResumo, type CatalogoResumo } from "./resumo";

const catalogo: CatalogoResumo = {
  testes: TESTES.map((t) => ({ ...t, derivadas: t.derivadas ?? [] })),
  protocolos: [{ codigo: "jp3", nome: "Jackson & Pollock 3 dobras", referencia: "Jackson & Pollock, 1978" }],
  tabelas: [
    {
      codigo: "vo2_teste",
      indicador: "vo2_cooper",
      fonte: "Tabela fictícia de teste",
      aprovadaPor: "rt",
      faixas: [{ sexo: "ambos", idadeMin: 18, idadeMax: 99, de: 40, ate: null, rotulo: "Bom" }],
    },
  ],
};

const r = (teste_codigo: string, campo_codigo: string, valor: number, lado = "", tentativa = 1) => ({
  teste_codigo,
  campo_codigo,
  lado,
  tentativa,
  valor,
  fora_da_faixa_confirmado: false,
});

const base: AvaliacaoParaResumo = {
  aluno_nome: "Pessoa Fictícia",
  sexo: "masculino",
  idade: 34,
  versao: 1,
  assinada_em: "2026-12-10T15:00:00Z",
  assinatura_nome: "Prof Fictício",
  assinatura_cref: "000000-G/CE",
  intervalo_reavaliacao_dias: 90,
  conversao_densidade: "siri",
  respostas: [
    r("antropometria", "massa", 80),
    r("antropometria", "estatura", 178),
    r("preensao", "preensao", 40, "D", 1),
    r("preensao", "preensao", 44, "D", 2),
    r("preensao", "preensao", 38, "E", 1),
    r("cooper", "cooper_distancia", 2600),
    r("cooper", "borg", 8),
  ],
  resultados: [
    { codigo: "vo2_cooper", valor: (2600 - 504.9) / 44.73, unidade: "ml/kg/min", protocolo_codigo: "" },
    { codigo: "percentual_gordura", valor: 14.24, unidade: "%", protocolo_codigo: "jp3" },
    { codigo: "massa_magra", valor: 68.6, unidade: "kg", protocolo_codigo: "jp3" },
    { codigo: "zona_1", valor: 125, unidade: "bpm", protocolo_codigo: "", detalhes: { nome: "Recuperação", fc_min: 125, fc_max: 138, fc_maxima_origem: "medida", referencia: "Karvonen et al., 1957" } },
  ],
  postural: { achados: [{ vista: "lateral_direita", regiao: "Cabeça", desvio: "Anteriorização", grau: "leve" }] },
};

describe("resumo da avaliação", () => {
  const res = montarResumo(base, catalogo);

  it("organiza por bloco, com melhor tentativa por lado e Borg", () => {
    expect(res.secoes.map((s) => s.bloco)).toEqual([3, 7, 9]);
    const preensao = res.secoes.find((s) => s.bloco === 7)!.testes[0]!;
    expect(preensao.itens.map((i) => `${i.rotulo}=${i.valor}`)).toEqual(["Força (direito)=44,0", "Força (esquerdo)=38,0"]);
    const cooper = res.secoes.find((s) => s.bloco === 9)!.testes[0]!;
    expect(cooper.itens.find((i) => i.codigo === "borg")?.valor).toBe("8");
  });

  it("classifica só com tabela aprovada e cita a fonte", () => {
    const vo2 = res.secoes.find((s) => s.bloco === 9)!.testes[0]!.itens.find((i) => i.codigo === "vo2_cooper")!;
    expect(vo2.classificacao).toBe("Bom");
    expect(res.referencias).toContain("Tabela fictícia de teste");
    const semAprovacao = montarResumo(base, { ...catalogo, tabelas: [{ ...catalogo.tabelas[0]!, aprovadaPor: null }] });
    const vo2b = semAprovacao.secoes.find((s) => s.bloco === 9)!.testes[0]!.itens.find((i) => i.codigo === "vo2_cooper")!;
    expect(vo2b.classificacao).toBeUndefined();
  });

  it("composição por protocolo, zonas, postural, referências e próxima reavaliação", () => {
    expect(res.composicao).toEqual([
      { protocolo: "Jackson & Pollock 3 dobras", percentualGordura: "14,2", massaGorda: undefined, massaMagra: "68,6", pesoMeta: undefined },
    ]);
    expect(res.zonas).toEqual([{ zona: "Zona 1", nome: "Recuperação", faixa: "125 a 138 bpm" }]);
    expect(res.postural[0]).toMatchObject({ vista: "Lateral direita", achado: "Cabeça: Anteriorização" });
    expect(res.referencias).toEqual(expect.arrayContaining(["Cooper, 1968", "Jackson & Pollock, 1978", "Siri, 1961", "Karvonen et al., 1957"]));
    expect(res.referencias).not.toContain("—");
    expect(res.cabecalho.proximaReavaliacao).toBe("10/03/2027");
  });
});

describe("séries de evolução", () => {
  it("só indicadores com 2 ou mais avaliações; % de gordura separada por protocolo", () => {
    const p = (data: string, tipo: "medida" | "resultado", codigo: string, valor: number, protocolo_codigo = "") => ({
      avaliacao_id: data,
      data,
      tipo,
      codigo,
      protocolo_codigo,
      lado: "",
      valor,
      unidade: "",
    });
    const series = montarSeries(
      [
        p("2026-01-01", "medida", "massa", 82),
        p("2026-04-01", "medida", "massa", 79),
        p("2026-01-01", "resultado", "percentual_gordura", 18, "jp3"),
        p("2026-04-01", "resultado", "percentual_gordura", 16, "jp3"),
        p("2026-04-01", "resultado", "percentual_gordura", 17, "jp7"),
        p("2026-04-01", "medida", "wells", 30),
      ],
      { jp3: "J&P 3" },
    );
    expect(series.map((s) => s.rotulo)).toEqual(["Massa corporal", "% de gordura (J&P 3)"]);
    expect(series[0]!.pontos.map((x) => x.valor)).toEqual([82, 79]);
  });
});
