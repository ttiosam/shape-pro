/**
 * Travas de segurança da avaliação (Anexo A.4) e classificação da pressão
 * arterial (bloco 2).
 */

export interface FaixaPressao {
  codigo: string;
  rotulo: string;
  /** Limite inferior inclusivo da sistólica e da diastólica para entrar na faixa. */
  pasMin: number;
  padMin: number;
  hipertensao: boolean;
}

/**
 * Tabela padrão, editável no banco. Fonte: Diretriz Brasileira de Hipertensão
 * Arterial 2025, conforme o documento da SHAPE (estágios 2 e 3 a conferir no
 * texto da diretriz). Pendente de aprovação do responsável técnico.
 * Ordem: da menos para a mais grave. A classe é a mais grave que a
 * sistólica OU a diastólica alcança.
 */
export const TABELA_PRESSAO_PADRAO: readonly FaixaPressao[] = [
  { codigo: "normal", rotulo: "Normal", pasMin: 0, padMin: 0, hipertensao: false },
  { codigo: "pre_hipertensao", rotulo: "Pré-hipertensão", pasMin: 120, padMin: 80, hipertensao: false },
  { codigo: "has_estagio_1", rotulo: "Hipertensão estágio 1", pasMin: 140, padMin: 90, hipertensao: true },
  { codigo: "has_estagio_2", rotulo: "Hipertensão estágio 2", pasMin: 160, padMin: 100, hipertensao: true },
  { codigo: "has_estagio_3", rotulo: "Hipertensão estágio 3", pasMin: 180, padMin: 110, hipertensao: true },
];

export function classificarPressao(
  pas: number,
  pad: number,
  tabela: readonly FaixaPressao[] = TABELA_PRESSAO_PADRAO,
): FaixaPressao {
  let classe = tabela[0]!;
  for (const f of tabela) if (pas >= f.pasMin || pad >= f.padMin) classe = f;
  return classe;
}

/** Média de duas (ou mais) medidas de pressão. */
export function mediaPressao(medidas: readonly { pas: number; pad: number }[]): { pas: number; pad: number } {
  if (medidas.length === 0) throw new RangeError("Informe ao menos uma medida");
  const n = medidas.length;
  return {
    pas: Math.round(medidas.reduce((s, m) => s + m.pas, 0) / n),
    pad: Math.round(medidas.reduce((s, m) => s + m.pad, 0) / n),
  };
}

export type MotivoBloqueio = "parq_positivo" | "dor_no_peito" | "pressao_hipertensao";

export const MENSAGEM_ENCAMINHAMENTO = "Encaminhar para avaliação médica antes de testes de esforço";

export interface LiberacaoMedica {
  data: string;
  medicoNome: string;
  crm: string;
  documentoId: string;
}

export interface SituacaoSeguranca {
  bloquearTestesMaximos: boolean;
  motivos: MotivoBloqueio[];
  mensagem: string | null;
  liberadoPorMedico: boolean;
}

/**
 * PAR-Q+ com "sim", dor no peito relatada ou pressão de repouso na faixa de
 * hipertensão bloqueiam os testes máximos. Uma liberação médica completa
 * (data, nome, CRM e documento) desbloqueia. Nunca sugere produto.
 */
export function avaliarSeguranca(p: {
  parqAlgumSim: boolean;
  dorNoPeito: boolean;
  pressao?: { pas: number; pad: number } | null;
  tabelaPressao?: readonly FaixaPressao[];
  liberacao?: LiberacaoMedica | null;
}): SituacaoSeguranca {
  const motivos: MotivoBloqueio[] = [];
  if (p.parqAlgumSim) motivos.push("parq_positivo");
  if (p.dorNoPeito) motivos.push("dor_no_peito");
  if (p.pressao && classificarPressao(p.pressao.pas, p.pressao.pad, p.tabelaPressao).hipertensao) {
    motivos.push("pressao_hipertensao");
  }
  const liberacaoValida = Boolean(
    p.liberacao &&
      p.liberacao.data &&
      p.liberacao.medicoNome.trim() &&
      /^\d{1,7}(\/?[A-Z]{2})?$/i.test(p.liberacao.crm.replace(/[\s.-]/g, "")) &&
      p.liberacao.documentoId,
  );
  const bloquear = motivos.length > 0 && !liberacaoValida;
  return {
    bloquearTestesMaximos: bloquear,
    motivos,
    mensagem: motivos.length > 0 && !liberacaoValida ? MENSAGEM_ENCAMINHAMENTO : null,
    liberadoPorMedico: motivos.length > 0 && liberacaoValida,
  };
}

export const MOTIVOS_INTERRUPCAO = [
  "Tontura",
  "Dor no peito",
  "Falta de ar desproporcional",
  "Dor muscular ou articular",
  "Náusea",
  "Pedido do avaliado",
  "Outro",
] as const;
