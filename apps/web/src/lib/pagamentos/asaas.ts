import { timingSafeEqual } from "node:crypto";
import type { CobrancaGateway, DadosCliente, EventoGateway, Forma, GatewayPagamento, NovaCobranca, TipoEvento } from "./gateway";

const BASES = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
} as const;

const FORMA_ASAAS: Record<Forma, string> = { pix: "PIX", cartao: "CREDIT_CARD", boleto: "BOLETO", indefinido: "UNDEFINED" };
const FORMA_NOSSA: Record<string, Forma> = { PIX: "pix", CREDIT_CARD: "cartao", DEBIT_CARD: "cartao", BOLETO: "boleto" };

const EVENTOS: Record<string, TipoEvento> = {
  PAYMENT_CREATED: "cobranca_criada",
  PAYMENT_UPDATED: "cobranca_atualizada",
  PAYMENT_CONFIRMED: "cobranca_paga",
  PAYMENT_RECEIVED: "cobranca_paga",
  PAYMENT_OVERDUE: "cobranca_vencida",
  PAYMENT_REFUNDED: "cobranca_estornada",
  PAYMENT_CHARGEBACK_REQUESTED: "cobranca_estornada",
  PAYMENT_DELETED: "cobranca_removida",
  SUBSCRIPTION_DELETED: "assinatura_cancelada",
  SUBSCRIPTION_INACTIVATED: "assinatura_cancelada",
};

interface PagamentoAsaas {
  id: string;
  subscription?: string | null;
  externalReference?: string | null;
  value?: number;
  dueDate?: string | null;
  billingType?: string;
  invoiceUrl?: string | null;
  paymentDate?: string | null;
  confirmedDate?: string | null;
  clientPaymentDate?: string | null;
}

export class ErroGateway extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function cobrancaDoAsaas(p: PagamentoAsaas): CobrancaGateway {
  const pago = p.confirmedDate ?? p.paymentDate ?? p.clientPaymentDate ?? null;
  return {
    ref: p.id,
    assinatura_ref: p.subscription ?? null,
    referencia_externa: p.externalReference ?? null,
    valor_centavos: p.value == null ? undefined : Math.round(p.value * 100),
    vencimento: p.dueDate ?? null,
    metodo: FORMA_NOSSA[p.billingType ?? ""] ?? "indefinido",
    url_fatura: p.invoiceUrl ?? null,
    pago_em: pago ? `${pago}T12:00:00-03:00` : null,
  };
}

/** Evento do webhook do Asaas no formato do banco. */
export function normalizarEventoAsaas(corpo: unknown): EventoGateway {
  const b = (corpo ?? {}) as { id?: string; event?: string; payment?: PagamentoAsaas; subscription?: { id: string; externalReference?: string | null } };
  if (!b.id || !b.event) throw new Error("Evento sem id ou tipo");
  const tipo = EVENTOS[b.event] ?? "ignorado";
  const id = `asaas:${b.id}`;
  if (tipo === "assinatura_cancelada") {
    return {
      id,
      tipo,
      dados: { assinatura_ref: b.subscription?.id ?? null, cobranca: { ref: "", referencia_externa: b.subscription?.externalReference ?? null } },
    };
  }
  if (tipo === "ignorado" || !b.payment) return { id, tipo: "ignorado", dados: {} };
  return { id, tipo, dados: { cobranca: cobrancaDoAsaas(b.payment) } };
}

export class GatewayAsaas implements GatewayPagamento {
  readonly nome = "asaas";
  private readonly base: string;

  constructor(
    private readonly opcoes: {
      apiKey: string;
      ambiente: "sandbox" | "producao";
      webhookToken: string;
      fetch?: typeof fetch;
    },
  ) {
    this.base = BASES[opcoes.ambiente];
  }

  private async chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const f = this.opcoes.fetch ?? fetch;
    const r = await f(`${this.base}${caminho}`, {
      method: metodo,
      headers: { "content-type": "application/json", access_token: this.opcoes.apiKey, "user-agent": "shape-pro" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await r.text();
    const json = texto ? (JSON.parse(texto) as T & { errors?: { description: string }[] }) : ({} as T & { errors?: { description: string }[] });
    if (!r.ok) {
      throw new ErroGateway(json.errors?.map((e) => e.description).join(" ") || `Erro ${r.status} no gateway`, r.status);
    }
    return json;
  }

  async criarCliente(c: DadosCliente): Promise<string> {
    const r = await this.chamar<{ id: string }>("POST", "/customers", {
      name: c.nome,
      cpfCnpj: c.cpf,
      email: c.email ?? undefined,
      mobilePhone: c.telefone ?? undefined,
      externalReference: c.referencia,
      notificationDisabled: false,
    });
    return r.id;
  }

  async criarAssinatura(c: NovaCobranca & { ciclo: "mensal" | "anual" }) {
    const s = await this.chamar<{ id: string }>("POST", "/subscriptions", {
      customer: c.cliente,
      billingType: FORMA_ASAAS[c.forma],
      value: c.valorCentavos / 100,
      nextDueDate: c.vencimento,
      cycle: c.ciclo === "anual" ? "YEARLY" : "MONTHLY",
      description: c.descricao.slice(0, 500),
      externalReference: c.referencia,
      callback: { successUrl: c.urlRetorno, autoRedirect: true },
    });
    const lista = await this.chamar<{ data: PagamentoAsaas[] }>("GET", `/subscriptions/${encodeURIComponent(s.id)}/payments`);
    const primeira = [...(lista.data ?? [])].sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))[0];
    if (!primeira) throw new ErroGateway("A assinatura foi criada sem cobrança", 502);
    return { ref: s.id, primeiraCobranca: { ...cobrancaDoAsaas(primeira), referencia_externa: c.referencia } };
  }

  async criarCobrancaAvulsa(c: NovaCobranca): Promise<CobrancaGateway> {
    const p = await this.chamar<PagamentoAsaas>("POST", "/payments", {
      customer: c.cliente,
      billingType: FORMA_ASAAS[c.forma],
      value: c.valorCentavos / 100,
      dueDate: c.vencimento,
      description: c.descricao.slice(0, 500),
      externalReference: c.referencia,
      callback: { successUrl: c.urlRetorno, autoRedirect: true },
    });
    return cobrancaDoAsaas(p);
  }

  async alterarValorCobranca(ref: string, valorCentavos: number, vencimento: string): Promise<void> {
    const atual = await this.chamar<PagamentoAsaas>("GET", `/payments/${encodeURIComponent(ref)}`);
    await this.chamar("PUT", `/payments/${encodeURIComponent(ref)}`, {
      value: valorCentavos / 100,
      dueDate: atual.dueDate ?? vencimento,
      billingType: atual.billingType ?? "UNDEFINED",
    });
  }

  async cancelarAssinatura(ref: string): Promise<void> {
    await this.chamar("DELETE", `/subscriptions/${encodeURIComponent(ref)}`);
  }

  webhookAutentico(cabecalhos: Headers): boolean {
    const recebido = Buffer.from(cabecalhos.get("asaas-access-token") ?? "");
    const esperado = Buffer.from(this.opcoes.webhookToken);
    return esperado.length > 0 && recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
  }

  lerEvento(corpo: unknown): EventoGateway {
    return normalizarEventoAsaas(corpo);
  }
}
