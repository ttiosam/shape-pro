/**
 * Regras da sessão de avaliação usadas pelo app (navegador e servidor).
 * Funções puras: recebem os dados do banco e devolvem o que gravar.
 */
import {
  calcularComposicao,
  compilar,
  fcMaxTanaka,
  zonasKarvonen,
  consolidar,
  pesoParaMeta,
  VERSAO_MOTOR,
  type CampoTeste,
  type Conversao,
  type Dobra,
  type EntradaComposicao,
  type FormulaDerivada,
  type ProtocoloComposicao,
  type Sexo,
} from "@shape/protocolos";

export { VERSAO_MOTOR };

export interface Resposta {
  campo: string;
  lado?: "" | "D" | "E";
  tentativa?: number;
  valor: number;
  confirmado?: boolean;
}

export interface TesteBanco {
  codigo: string;
  nome: string;
  bloco: number;
  objetivo: string;
  instrucoes: string;
  materiais: string;
  campos: CampoTeste[];
  derivadas: FormulaDerivada[];
  maximo: boolean;
  exige_experiencia: boolean;
  borg_ao_final: boolean;
  versao: number;
}

export interface ProtocoloBanco {
  codigo: string;
  nome: string;
  metodo: "dobras" | "perimetros";
  saida: "densidade" | "percentual_gordura";
  variantes: ProtocoloComposicao["variantes"];
  populacao: string;
  referencia: string;
  status: ProtocoloComposicao["status"];
  observacao: string | null;
  versao: number;
}

export interface ResultadoGravar {
  codigo: string;
  valor: number;
  unidade: string;
  protocolo?: string;
  protocolo_versao?: number;
  formula?: string;
  detalhes?: Record<string, unknown>;
}

/** Chave de um campo consolidado: "campo" ou "campo_D"/"campo_E". */
export const chave = (campo: string, lado?: string) => (lado ? `${campo}_${lado}` : campo);

/**
 * Consolida as tentativas de cada campo pela regra do campo (melhor, média,
 * mediana). Campos com lado viram campo_D e campo_E.
 */
export function consolidarRespostas(campos: readonly CampoTeste[], respostas: readonly Resposta[]): Record<string, number> {
  const saida: Record<string, number> = {};
  for (const c of campos) {
    const lados = c.lados ? (["D", "E"] as const) : ([""] as const);
    for (const lado of lados) {
      const valores = respostas
        .filter((r) => r.campo === c.codigo && (r.lado ?? "") === lado && Number.isFinite(r.valor))
        .map((r) => r.valor);
      if (valores.length) saida[chave(c.codigo, lado)] = consolidar(valores, c.regra);
    }
  }
  return saida;
}

/** Variáveis-base de toda fórmula. */
export function variaveisBase(p: { idade: number; sexo: Sexo; massa?: number; estatura?: number }) {
  const v: Record<string, number> = { idade: p.idade, sexo_masculino: p.sexo === "masculino" ? 1 : 0 };
  if (p.massa != null) v.massa = p.massa;
  if (p.estatura != null) v.estatura = p.estatura;
  return v;
}

/** Calcula as fórmulas derivadas que têm todas as variáveis disponíveis. */
export function calcularDerivadas(derivadas: readonly FormulaDerivada[], vars: Record<string, number>): ResultadoGravar[] {
  const out: ResultadoGravar[] = [];
  for (const d of derivadas) {
    const f = compilar(d.expressao);
    if (!f.variaveis.every((v) => v in vars)) continue;
    try {
      out.push({ codigo: d.codigo, valor: f.avaliar(vars), unidade: d.unidade, formula: d.expressao, detalhes: { referencia: d.referencia } });
    } catch {
      // divisão por zero etc.: sem resultado
    }
  }
  return out;
}

export function protocoloDoBanco(p: ProtocoloBanco): ProtocoloComposicao {
  return {
    codigo: p.codigo,
    nome: p.nome,
    metodo: p.metodo,
    saida: p.saida,
    variantes: p.variantes,
    populacao: p.populacao,
    referencia: p.referencia,
    status: p.status,
    observacao: p.observacao ?? undefined,
    versao: p.versao,
  };
}

export interface LinhaComposicao {
  protocolo: string;
  nome: string;
  erro?: string;
  avisos: string[];
  percentualGordura?: number;
  densidade?: number | null;
  massaGordaKg?: number;
  massaMagraKg?: number;
  pesoMetaKg?: number | null;
  soma?: number | null;
}

/** Aplica cada protocolo escolhido; resultados lado a lado. */
export function calcularComposicaoVarios(
  protocolos: readonly ProtocoloBanco[],
  entrada: EntradaComposicao,
  conversao: Conversao,
  metaPercentual: number | null,
): { linhas: LinhaComposicao[]; resultados: ResultadoGravar[] } {
  const linhas: LinhaComposicao[] = [];
  const resultados: ResultadoGravar[] = [];
  for (const p of protocolos) {
    try {
      const r = calcularComposicao(protocoloDoBanco(p), entrada, conversao);
      const meta = metaPercentual ? pesoParaMeta(r.massaMagraKg, metaPercentual) : null;
      linhas.push({
        protocolo: p.codigo,
        nome: p.nome,
        avisos: r.avisos,
        percentualGordura: r.percentualGordura,
        densidade: r.densidade,
        massaGordaKg: r.massaGordaKg,
        massaMagraKg: r.massaMagraKg,
        pesoMetaKg: meta,
        soma: r.soma,
      });
      const base = { protocolo: p.codigo, protocolo_versao: p.versao, formula: r.expressao };
      const detalhes = { conversao: r.conversao, soma: r.soma, avisos: r.avisos };
      resultados.push({ ...base, codigo: "percentual_gordura", valor: r.percentualGordura, unidade: "%", detalhes });
      if (r.densidade != null) resultados.push({ ...base, codigo: "densidade", valor: r.densidade, unidade: "g/ml", detalhes });
      resultados.push({ ...base, codigo: "massa_gorda", valor: r.massaGordaKg, unidade: "kg", detalhes });
      resultados.push({ ...base, codigo: "massa_magra", valor: r.massaMagraKg, unidade: "kg", detalhes });
      if (meta != null) {
        resultados.push({ ...base, codigo: "peso_meta", valor: meta, unidade: "kg", detalhes: { ...detalhes, meta_percentual: metaPercentual } });
      }
    } catch (e) {
      linhas.push({ protocolo: p.codigo, nome: p.nome, erro: (e as Error).message, avisos: [] });
    }
  }
  return { linhas, resultados };
}

/** Monta a entrada do motor de composição a partir dos valores consolidados. */
export function entradaComposicao(p: {
  sexo: Sexo;
  idade: number;
  antropometria: Record<string, number>;
  dobras: Record<string, number>;
}): EntradaComposicao | null {
  const massa = p.antropometria.massa;
  const estatura = p.antropometria.estatura;
  if (massa == null || estatura == null) return null;
  return {
    sexo: p.sexo,
    idade: p.idade,
    massa,
    estatura,
    dobras: p.dobras as Partial<Record<Dobra, number>>,
    perimetro_abdomen: p.antropometria.perimetro_abdomen,
    perimetro_quadril: p.antropometria.perimetro_quadril,
    perimetro_cintura: p.antropometria.perimetro_cintura,
  };
}

/** Respostas de um teste vindas do banco → formato de edição. */
export function respostasDoTeste(
  todas: readonly { teste_codigo: string; campo_codigo: string; lado: string; tentativa: number; valor: number | string; fora_da_faixa_confirmado: boolean }[],
  teste: string,
): Resposta[] {
  return todas
    .filter((r) => r.teste_codigo === teste)
    .map((r) => ({
      campo: r.campo_codigo,
      lado: r.lado as Resposta["lado"],
      tentativa: r.tentativa,
      valor: Number(r.valor),
      confirmado: r.fora_da_faixa_confirmado,
    }));
}

/**
 * Zonas de treino por Karvonen: FC de repouso do bloco 2 e FC máxima medida
 * (ou estimada por Tanaka quando não houver medida).
 */
export function resultadosZonas(p: { fcRepouso?: number; fcMaxMedida?: number; idade: number }): ResultadoGravar[] {
  if (p.fcRepouso == null) return [];
  const medida = p.fcMaxMedida != null;
  const fcMax = medida ? p.fcMaxMedida! : fcMaxTanaka(p.idade);
  if (fcMax <= p.fcRepouso) return [];
  const origem = medida ? "medida" : "Tanaka et al., 2001";
  return zonasKarvonen(p.fcRepouso, fcMax).map((z) => ({
    codigo: `zona_${z.zona}`,
    valor: z.fcMin,
    unidade: "bpm",
    formula: `FCrep + ${z.de}..${z.ate} × (FCmáx − FCrep)`,
    detalhes: { nome: z.nome, fc_min: z.fcMin, fc_max: z.fcMax, fc_repouso: p.fcRepouso, fc_maxima: Math.round(fcMax), fc_maxima_origem: origem, referencia: "Karvonen et al., 1957" },
  }));
}
