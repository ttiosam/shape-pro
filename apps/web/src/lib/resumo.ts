/**
 * Resumo de uma avaliação assinada: o que vai para a tela de resultados, para
 * o PDF e para o link compartilhado. Função pura (sem banco).
 *
 * Regras: só mostra o que foi medido ou calculado; classificação só com
 * tabela normativa aprovada; toda fórmula e tabela usada entra nas referências.
 */
import { BLOCOS, classificar, type CampoTeste, type FormulaDerivada, type Sexo, type TabelaNormativa } from "@shape/protocolos";
import { consolidarRespostas, respostasDoTeste } from "./avaliacao";

type RespostaBanco = Parameters<typeof respostasDoTeste>[0][number];

export interface ResultadoBanco {
  codigo: string;
  valor: number | string;
  unidade: string;
  protocolo_codigo: string;
  protocolo_versao?: number | null;
  formula?: string | null;
  detalhes?: Record<string, unknown> | null;
}

export interface AvaliacaoParaResumo {
  aluno_nome: string;
  sexo: Sexo;
  idade: number;
  origem?: string;
  versao: number;
  assinada_em: string | null;
  assinatura_nome: string | null;
  assinatura_cref: string | null;
  realizada_em?: string | null;
  observacoes?: string | null;
  intervalo_reavaliacao_dias?: number;
  conversao_densidade?: string;
  modelo_personalizado?: { nome: string; campos: CampoTeste[] } | null;
  postural?: { achados?: { vista: string; regiao: string; desvio: string; grau: string; obs?: string }[]; observacoes?: string };
  respostas: RespostaBanco[];
  resultados: ResultadoBanco[];
}

export interface CatalogoResumo {
  testes: { codigo: string; nome: string; bloco: number; campos: CampoTeste[]; derivadas: FormulaDerivada[]; referencia?: string | null }[];
  protocolos: { codigo: string; nome: string; referencia: string }[];
  tabelas: TabelaNormativa[];
}

export interface ItemResumo {
  codigo: string;
  rotulo: string;
  valor: string;
  unidade: string;
  classificacao?: string;
}

export interface SecaoResumo {
  bloco: number;
  titulo: string;
  testes: { nome: string; itens: ItemResumo[] }[];
}

export interface LinhaComposicaoResumo {
  protocolo: string;
  versao?: number;
  formula?: string;
  percentualGordura?: string;
  massaGorda?: string;
  massaMagra?: string;
  pesoMeta?: string;
}

export interface Resumo {
  cabecalho: {
    aluno: string;
    idade: number;
    sexo: Sexo;
    data: string | null;
    /** Data e hora em que a avaliação foi realizada. */
    realizadaEm?: string | null;
    profissional: string | null;
    cref: string | null;
    versao: number;
    proximaReavaliacao: string | null;
  };
  secoes: SecaoResumo[];
  composicao: LinhaComposicaoResumo[];
  zonas: { zona: string; nome: string; faixa: string }[];
  postural: { vista: string; achado: string; grau: string; obs?: string }[];
  observacoesPosturais?: string;
  observacoes?: string;
  referencias: string[];
}

const VISTA: Record<string, string> = {
  anterior: "Anterior",
  posterior: "Posterior",
  lateral_direita: "Lateral direita",
  lateral_esquerda: "Lateral esquerda",
};

export const formatar = (v: number, casas = 1) =>
  Number.isFinite(v) ? v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas === 0 ? 0 : Math.min(casas, 1) }) : "—";

const LADO: Record<string, string> = { D: " (direito)", E: " (esquerdo)" };

function dataBR(iso: string | Date): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function montarResumo(a: AvaliacaoParaResumo, cat: CatalogoResumo): Resumo {
  const referencias = new Set<string>();
  const tabelaDe = (codigo: string) => cat.tabelas.find((t) => t.indicador === codigo);
  const classificacao = (codigo: string, valor: number) => {
    const c = classificar(valor, tabelaDe(codigo), a.sexo, a.idade);
    if (c) referencias.add(c.fonte);
    return c?.rotulo;
  };

  // Testes presentes, na ordem dos blocos.
  const codigosTestes = [...new Set(a.respostas.map((r) => r.teste_codigo))];
  const porBloco = new Map<number, SecaoResumo>();
  const secao = (bloco: number, titulo?: string) => {
    if (!porBloco.has(bloco)) {
      porBloco.set(bloco, { bloco, titulo: titulo ?? BLOCOS.find((b) => b.numero === bloco)?.nome ?? `Bloco ${bloco}`, testes: [] });
    }
    return porBloco.get(bloco)!;
  };

  for (const codigo of codigosTestes) {
    const personalizado = codigo === "personalizado";
    const teste = personalizado
      ? a.modelo_personalizado
        ? { codigo, nome: a.modelo_personalizado.nome, bloco: 10, campos: a.modelo_personalizado.campos, derivadas: [] as FormulaDerivada[], referencia: null }
        : undefined
      : cat.testes.find((t) => t.codigo === codigo);
    if (!teste) continue;
    const respostas = respostasDoTeste(a.respostas, codigo);
    const valores = consolidarRespostas(teste.campos, respostas);
    const itens: ItemResumo[] = [];
    for (const c of teste.campos) {
      for (const lado of c.lados ? ["D", "E"] : [""]) {
        const k = lado ? `${c.codigo}_${lado}` : c.codigo;
        const v = valores[k];
        if (v == null) continue;
        itens.push({
          codigo: k,
          rotulo: c.rotulo + (LADO[lado] ?? ""),
          valor: formatar(v, c.casasDecimais ?? (Number.isInteger(v) ? 0 : 1)),
          unidade: c.unidade,
          classificacao: classificacao(c.codigo, v),
        });
      }
    }
    const borg = respostas.find((r) => r.campo === "borg");
    if (borg) itens.push({ codigo: "borg", rotulo: "Percepção de esforço (Borg)", valor: formatar(borg.valor, 0), unidade: "0 a 10" });
    for (const d of teste.derivadas ?? []) {
      const r = a.resultados.find((x) => x.codigo === d.codigo && !x.protocolo_codigo);
      if (!r) continue;
      const v = Number(r.valor);
      referencias.add(d.referencia);
      itens.push({ codigo: d.codigo, rotulo: d.rotulo, valor: formatar(v, 1), unidade: d.unidade, classificacao: classificacao(d.codigo, v) });
    }
    if (teste.referencia) referencias.add(teste.referencia);
    if (itens.length) secao(teste.bloco, personalizado ? "Avaliação personalizada" : undefined).testes.push({ nome: teste.nome, itens });
  }

  // Composição por protocolo (lado a lado).
  const protocolos = [...new Set(a.resultados.filter((r) => r.protocolo_codigo).map((r) => r.protocolo_codigo))];
  const composicao = protocolos.map((p) => {
    const de = (c: string) => a.resultados.find((r) => r.protocolo_codigo === p && r.codigo === c);
    const f = (c: string) => {
      const r = de(c);
      return r ? formatar(Number(r.valor), 1) : undefined;
    };
    const info = cat.protocolos.find((x) => x.codigo === p);
    if (info) referencias.add(info.referencia);
    const pg = de("percentual_gordura");
    return {
      protocolo: info?.nome ?? p,
      versao: pg?.protocolo_versao ?? undefined,
      formula: pg?.formula ?? undefined,
      percentualGordura: f("percentual_gordura"),
      massaGorda: f("massa_gorda"),
      massaMagra: f("massa_magra"),
      pesoMeta: f("peso_meta"),
    };
  });
  if (composicao.length) {
    referencias.add(a.conversao_densidade === "brozek" ? "Brozek et al., 1963" : "Siri, 1961");
  }

  // Zonas de Karvonen.
  const zonas = a.resultados
    .filter((r) => /^zona_\d$/.test(r.codigo))
    .sort((x, y) => x.codigo.localeCompare(y.codigo))
    .map((r) => {
      const d = r.detalhes ?? {};
      if (d.referencia) referencias.add(String(d.referencia));
      if (d.fc_maxima_origem && d.fc_maxima_origem !== "medida") referencias.add(String(d.fc_maxima_origem));
      return { zona: r.codigo.replace("zona_", "Zona "), nome: String(d.nome ?? ""), faixa: `${d.fc_min ?? r.valor} a ${d.fc_max ?? "—"} bpm` };
    });

  const postural = (a.postural?.achados ?? []).map((x) => ({
    vista: VISTA[x.vista] ?? x.vista,
    achado: `${x.regiao}: ${x.desvio}`,
    grau: x.grau,
    obs: x.obs || undefined,
  }));

  const proxima =
    a.assinada_em && a.intervalo_reavaliacao_dias
      ? dataBR(new Date(new Date(a.assinada_em).getTime() + a.intervalo_reavaliacao_dias * 86_400_000))
      : null;

  return {
    cabecalho: {
      aluno: a.aluno_nome,
      idade: a.idade,
      sexo: a.sexo,
      data: a.realizada_em ? dataBR(a.realizada_em) : a.assinada_em ? dataBR(a.assinada_em) : null,
      realizadaEm: a.realizada_em
        ? new Date(a.realizada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })
        : null,
      profissional: a.assinatura_nome,
      cref: a.assinatura_cref,
      versao: a.versao,
      proximaReavaliacao: proxima,
    },
    secoes: [...porBloco.values()].sort((x, y) => x.bloco - y.bloco),
    composicao,
    zonas,
    postural,
    observacoesPosturais: a.postural?.observacoes || undefined,
    observacoes: a.observacoes?.trim() || undefined,
    referencias: [...referencias].filter((r) => r && r.trim() !== "—").sort((x, y) => x.localeCompare(y, "pt-BR")),
  };
}

/** Pontos de uma série de evolução (uma linha por indicador). */
export interface PontoSerie {
  avaliacao_id: string;
  data: string;
  tipo: "medida" | "resultado";
  codigo: string;
  protocolo_codigo: string;
  lado: string;
  valor: number | string;
  unidade: string;
}

export interface Serie {
  chave: string;
  rotulo: string;
  unidade: string;
  pontos: { data: string; valor: number }[];
}

/** Indicadores que valem um gráfico de evolução, na ordem em que aparecem. */
export const INDICADORES_EVOLUCAO: { tipo: "medida" | "resultado"; codigo: string; rotulo: string; porProtocolo?: boolean }[] = [
  { tipo: "medida", codigo: "massa", rotulo: "Massa corporal" },
  { tipo: "resultado", codigo: "imc", rotulo: "IMC" },
  { tipo: "resultado", codigo: "percentual_gordura", rotulo: "% de gordura", porProtocolo: true },
  { tipo: "resultado", codigo: "massa_magra", rotulo: "Massa livre de gordura", porProtocolo: true },
  { tipo: "medida", codigo: "perimetro_cintura", rotulo: "Perímetro da cintura" },
  { tipo: "medida", codigo: "perimetro_abdomen", rotulo: "Perímetro do abdômen" },
  { tipo: "medida", codigo: "perimetro_quadril", rotulo: "Perímetro do quadril" },
  { tipo: "resultado", codigo: "rcq", rotulo: "Relação cintura-quadril" },
  { tipo: "medida", codigo: "fc_repouso", rotulo: "FC de repouso" },
  { tipo: "medida", codigo: "wells", rotulo: "Sentar e alcançar" },
  { tipo: "medida", codigo: "flexoes_1min", rotulo: "Flexões em 1 minuto" },
  { tipo: "medida", codigo: "abdominais_1min", rotulo: "Abdominais em 1 minuto" },
  { tipo: "medida", codigo: "salto_vertical", rotulo: "Salto vertical" },
  { tipo: "resultado", codigo: "vo2_cooper", rotulo: "VO2máx (Cooper)" },
  { tipo: "resultado", codigo: "vo2_rockport", rotulo: "VO2máx (Rockport)" },
  { tipo: "medida", codigo: "vo2_exame", rotulo: "VO2máx (exame)" },
];

export function montarSeries(pontos: readonly PontoSerie[], nomesProtocolo: Record<string, string> = {}): Serie[] {
  const series: Serie[] = [];
  for (const ind of INDICADORES_EVOLUCAO) {
    const doIndicador = pontos.filter((p) => p.tipo === ind.tipo && p.codigo === ind.codigo && (p.lado ?? "") === "");
    const grupos = ind.porProtocolo ? [...new Set(doIndicador.map((p) => p.protocolo_codigo))] : [""];
    for (const g of grupos) {
      const ps = doIndicador
        .filter((p) => !ind.porProtocolo || p.protocolo_codigo === g)
        .map((p) => ({ data: p.data, valor: Number(p.valor), unidade: p.unidade }))
        .filter((p) => Number.isFinite(p.valor))
        .sort((x, y) => x.data.localeCompare(y.data));
      // Uma medida por avaliação (a mesma data pode repetir se o campo existir em dois testes).
      const unicos = ps.filter((p, i) => i === 0 || p.data !== ps[i - 1]!.data);
      if (unicos.length < 2) continue;
      series.push({
        chave: g ? `${ind.codigo}:${g}` : ind.codigo,
        rotulo: g ? `${ind.rotulo} (${nomesProtocolo[g] ?? g})` : ind.rotulo,
        unidade: unicos[0]!.unidade,
        pontos: unicos.map(({ data, valor }) => ({ data, valor })),
      });
    }
  }
  return series;
}
