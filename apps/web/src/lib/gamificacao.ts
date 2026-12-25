/** Regras de exibição da gamificação (cálculos de verdade ficam no banco). */

export interface Nivel {
  nome: string;
  xp: number;
}

export interface ProgressoNivel {
  atual: Nivel;
  proximo: Nivel | null;
  /** XP que falta para o próximo nível (0 no último). */
  falta: number;
  /** Fração do caminho entre o nível atual e o próximo, de 0 a 1. */
  fracao: number;
}

export function progressoNivel(xp: number, niveis: Nivel[]): ProgressoNivel {
  const ordenados = [...niveis].sort((a, b) => a.xp - b.xp);
  let i = 0;
  for (let k = 0; k < ordenados.length; k++) if (ordenados[k]!.xp <= xp) i = k;
  const atual = ordenados[i]!;
  const proximo = ordenados[i + 1] ?? null;
  if (!proximo) return { atual, proximo, falta: 0, fracao: 1 };
  const fracao = Math.min(1, Math.max(0, (xp - atual.xp) / (proximo.xp - atual.xp)));
  return { atual, proximo, falta: Math.max(0, proximo.xp - xp), fracao };
}

export interface Lancamento {
  origem: "evento" | "resgate" | "estorno" | "expiracao" | "ajuste";
  evento: string | null;
  valor: number;
  observacao: string | null;
}

const EVENTOS: Record<string, string> = {
  treino_concluido: "Treino concluído",
  semana_meta: "Semana com a meta de treinos",
  avaliacao_inicial: "Avaliação física inicial",
  reavaliacao_no_prazo: "Reavaliação no prazo",
  desafio: "Desafio concluído",
  indicacao: "Indicação que virou assinante",
};

export function descreverLancamento(l: Lancamento): string {
  switch (l.origem) {
    case "evento":
      return EVENTOS[l.evento ?? ""] ?? "Pontos";
    case "resgate":
      return `Resgate: ${l.observacao ?? "recompensa"}`;
    case "estorno":
      return l.valor > 0 ? "Cupom cancelado (coins devolvidos)" : `Estorno: ${l.observacao ?? "revisão"}`;
    case "expiracao":
      return "Coins vencidos";
    default:
      return l.observacao ?? "Ajuste";
  }
}

export type TipoRecompensa = "desconto_pct" | "valor_fixo" | "brinde" | "acesso_antecipado" | "evento";

export const NOMES_TIPO_RECOMPENSA: Record<TipoRecompensa, string> = {
  desconto_pct: "Desconto (%)",
  valor_fixo: "Desconto em reais",
  brinde: "Brinde",
  acesso_antecipado: "Acesso antecipado",
  evento: "Evento",
};

export function descreverBeneficio(tipo: TipoRecompensa, valor: number | null): string {
  if (tipo === "desconto_pct") return `${Number(valor)}% de desconto`;
  if (tipo === "valor_fixo") return `${((Number(valor) || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de desconto`;
  return NOMES_TIPO_RECOMPENSA[tipo];
}

/** Custo de referência de uma recompensa para a loja, em centavos. */
export function custoReferencia(coins: number, centavosPorCoin: number): number {
  return Math.round(coins * centavosPorCoin);
}

/** Normaliza o que o atendente digitou ou o leitor de QR devolveu. */
export function normalizarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function tipoDeCodigo(codigo: string): "cupom" | "membro" | "reserva" | null {
  if (/^M[A-Z2-9]{9}$/.test(codigo)) return "membro";
  if (/^R[A-Z2-9]{9}$/.test(codigo)) return "reserva";
  if (/^[A-Z2-9]{8}$/.test(codigo)) return "cupom";
  return null;
}
