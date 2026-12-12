/**
 * Interface do gateway de pagamento. O app e o banco só conhecem estes tipos;
 * trocar o Asaas por outro gateway é escrever outra implementação.
 */

export type Ciclo = "mensal" | "anual";
export type Forma = "pix" | "cartao" | "boleto" | "indefinido";

export interface CobrancaGateway {
  ref: string;
  assinatura_ref?: string | null;
  referencia_externa?: string | null;
  valor_centavos?: number;
  vencimento?: string | null;
  metodo?: Forma;
  url_fatura?: string | null;
  pago_em?: string | null;
}

export type TipoEvento =
  | "cobranca_criada"
  | "cobranca_atualizada"
  | "cobranca_paga"
  | "cobranca_vencida"
  | "cobranca_estornada"
  | "cobranca_removida"
  | "assinatura_cancelada"
  | "ignorado";

export interface EventoGateway {
  id: string;
  tipo: TipoEvento;
  dados: { cobranca?: CobrancaGateway; assinatura_ref?: string | null };
}

export interface DadosCliente {
  nome: string;
  email: string | null;
  cpf: string;
  telefone: string | null;
  referencia: string;
}

export interface NovaCobranca {
  cliente: string;
  valorCentavos: number;
  forma: Forma;
  descricao: string;
  /** Nosso id da assinatura: volta nos eventos. */
  referencia: string;
  vencimento: string;
  urlRetorno: string;
}

export interface GatewayPagamento {
  readonly nome: string;
  criarCliente(c: DadosCliente): Promise<string>;
  criarAssinatura(c: NovaCobranca & { ciclo: Ciclo }): Promise<{ ref: string; primeiraCobranca: CobrancaGateway }>;
  criarCobrancaAvulsa(c: NovaCobranca): Promise<CobrancaGateway>;
  alterarValorCobranca(ref: string, valorCentavos: number, vencimento: string): Promise<void>;
  cancelarAssinatura(ref: string): Promise<void>;
  webhookAutentico(cabecalhos: Headers): boolean;
  lerEvento(corpo: unknown): EventoGateway;
}

/** O gateway exige um valor mínimo por cobrança. */
export const VALOR_MINIMO_CENTAVOS = 500;

/** Quanto do crédito da avaliação entra numa cobrança. */
export function creditoAplicavel(valorCentavos: number, creditoCentavos: number): number {
  return Math.max(0, Math.min(creditoCentavos, valorCentavos - VALOR_MINIMO_CENTAVOS));
}

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: centavos % 100 ? 2 : 0 });

/** CPF com dígitos verificadores válidos (só números na saída). */
export function cpfValido(entrada: string): string | null {
  const d = entrada.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return null;
  const digito = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]) ? d : null;
}

/** Data (AAAA-MM-DD) de hoje + n dias, no horário de Brasília. */
export function diaMais(dias: number, agora = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(agora.getTime() + dias * 86_400_000));
}

export interface PlanoPreco {
  codigo: string;
  nome: string;
  preco_avulso_centavos: number | null;
  preco_mensal_centavos: number | null;
  preco_anual_mensal_centavos: number | null;
}

/**
 * Comparação "avulso × plano" para o checkout: quanto custa um ano de
 * reavaliações avulsas contra um ano de cada plano. Só números; quem decide
 * o que vale é o cliente.
 */
export function comparacaoAnual(planos: readonly PlanoPreco[], reavaliacoesPorAno = 4) {
  const avulsa = planos.find((p) => p.preco_avulso_centavos != null);
  const custoAvulso = avulsa ? avulsa.preco_avulso_centavos! * reavaliacoesPorAno : null;
  return {
    avulso: custoAvulso == null ? null : { nome: avulsa!.nome, por_ano: custoAvulso, reavaliacoes: reavaliacoesPorAno },
    planos: planos
      .filter((p) => p.preco_mensal_centavos != null || p.preco_anual_mensal_centavos != null)
      .map((p) => ({
        codigo: p.codigo,
        nome: p.nome,
        mensal_por_ano: p.preco_mensal_centavos == null ? null : p.preco_mensal_centavos * 12,
        anual_por_ano: p.preco_anual_mensal_centavos == null ? null : p.preco_anual_mensal_centavos * 12,
        economia_anual: p.preco_mensal_centavos != null && p.preco_anual_mensal_centavos != null
          ? (p.preco_mensal_centavos - p.preco_anual_mensal_centavos) * 12
          : null,
      })),
  };
}
