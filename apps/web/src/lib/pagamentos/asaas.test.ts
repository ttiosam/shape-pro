import { describe, expect, it, vi } from "vitest";
import { GatewayAsaas, normalizarEventoAsaas } from "./asaas";
import { comparacaoAnual, cpfValido, creditoAplicavel, diaMais } from "./gateway";

function fetchFalso(respostas: Record<string, unknown>) {
  const chamadas: { metodo: string; url: string; corpo: unknown; chave: string | null }[] = [];
  const f = vi.fn(async (url: string, init: RequestInit) => {
    const metodo = init.method ?? "GET";
    chamadas.push({ metodo, url, corpo: init.body ? JSON.parse(String(init.body)) : undefined, chave: new Headers(init.headers).get("access_token") });
    const chave = `${metodo} ${url.replace(/^https:\/\/[^/]+\/v3/, "")}`;
    const r = respostas[chave];
    if (r === undefined) return new Response(JSON.stringify({ errors: [{ description: "não encontrado" }] }), { status: 404 });
    return new Response(JSON.stringify(r), { status: 200 });
  });
  return { f: f as unknown as typeof fetch, chamadas };
}

const gw = (f: typeof fetch) => new GatewayAsaas({ apiKey: "chave", ambiente: "sandbox", webhookToken: "segredo", fetch: f });

describe("Asaas", () => {
  it("cria assinatura e devolve a primeira cobrança com a fatura", async () => {
    const { f, chamadas } = fetchFalso({
      "POST /subscriptions": { id: "sub_1" },
      "GET /subscriptions/sub_1/payments": {
        data: [
          { id: "pay_2", dueDate: "2027-01-15", value: 119 },
          { id: "pay_1", dueDate: "2026-12-15", value: 119, invoiceUrl: "https://sandbox.asaas.com/i/1", billingType: "PIX", subscription: "sub_1" },
        ],
      },
    });
    const r = await gw(f).criarAssinatura({
      cliente: "cus_1",
      valorCentavos: 11900,
      ciclo: "mensal",
      forma: "pix",
      descricao: "Evolução",
      referencia: "ass-1",
      vencimento: "2026-12-15",
      urlRetorno: "https://app.exemplo/app/pagamentos",
    });
    expect(r).toEqual({
      ref: "sub_1",
      primeiraCobranca: expect.objectContaining({ ref: "pay_1", valor_centavos: 11900, url_fatura: "https://sandbox.asaas.com/i/1", metodo: "pix", referencia_externa: "ass-1" }),
    });
    expect(chamadas[0]).toMatchObject({
      url: "https://api-sandbox.asaas.com/v3/subscriptions",
      chave: "chave",
      corpo: { customer: "cus_1", billingType: "PIX", value: 119, cycle: "MONTHLY", externalReference: "ass-1" },
    });
  });

  it("anual vira ciclo anual; erro do gateway vira mensagem legível", async () => {
    const { f, chamadas } = fetchFalso({});
    await expect(
      gw(f).criarAssinatura({ cliente: "c", valorCentavos: 118800, ciclo: "anual", forma: "cartao", descricao: "x", referencia: "r", vencimento: "2026-12-15", urlRetorno: "https://a" }),
    ).rejects.toThrow("não encontrado");
    expect(chamadas[0]!.corpo).toMatchObject({ cycle: "YEARLY", billingType: "CREDIT_CARD", value: 1188 });
  });

  it("ajusta o valor mantendo vencimento e forma da cobrança", async () => {
    const { f, chamadas } = fetchFalso({
      "GET /payments/pay_9": { id: "pay_9", dueDate: "2027-01-15", billingType: "CREDIT_CARD" },
      "PUT /payments/pay_9": { id: "pay_9" },
    });
    await gw(f).alterarValorCobranca("pay_9", 3300, "2027-01-10");
    expect(chamadas[1]).toMatchObject({ metodo: "PUT", corpo: { value: 33, dueDate: "2027-01-15", billingType: "CREDIT_CARD" } });
  });

  it("autentica o webhook pelo token", () => {
    const g = gw(fetchFalso({}).f);
    expect(g.webhookAutentico(new Headers({ "asaas-access-token": "segredo" }))).toBe(true);
    expect(g.webhookAutentico(new Headers({ "asaas-access-token": "outro!!" }))).toBe(false);
    expect(g.webhookAutentico(new Headers())).toBe(false);
  });

  it("normaliza eventos", () => {
    expect(
      normalizarEventoAsaas({ id: "evt_1", event: "PAYMENT_RECEIVED", payment: { id: "pay_1", subscription: "sub_1", value: 99.9, paymentDate: "2026-12-12", billingType: "PIX" } }),
    ).toEqual({
      id: "asaas:evt_1",
      tipo: "cobranca_paga",
      dados: { cobranca: expect.objectContaining({ ref: "pay_1", assinatura_ref: "sub_1", valor_centavos: 9990, metodo: "pix", pago_em: "2026-12-12T12:00:00-03:00" }) },
    });
    expect(normalizarEventoAsaas({ id: "evt_2", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1", externalReference: "a" } })).toMatchObject({
      tipo: "assinatura_cancelada",
      dados: { assinatura_ref: "sub_1" },
    });
    expect(normalizarEventoAsaas({ id: "evt_3", event: "PAYMENT_CHECKOUT_VIEWED", payment: { id: "p" } }).tipo).toBe("ignorado");
    expect(() => normalizarEventoAsaas({})).toThrow();
  });
});

describe("regras de checkout", () => {
  it("crédito deixa o mínimo de R$ 5 na cobrança", () => {
    expect(creditoAplicavel(11900, 20000)).toBe(11400);
    expect(creditoAplicavel(22900, 20000)).toBe(20000);
    expect(creditoAplicavel(400, 20000)).toBe(0);
  });

  it("valida CPF", () => {
    expect(cpfValido("529.982.247-25")).toBe("52998224725");
    expect(cpfValido("111.111.111-11")).toBeNull();
    expect(cpfValido("529.982.247-24")).toBeNull();
  });

  it("compara um ano de avulsas com os planos", () => {
    const c = comparacaoAnual([
      { codigo: "avulsa", nome: "Avaliação avulsa", preco_avulso_centavos: 20000, preco_mensal_centavos: null, preco_anual_mensal_centavos: null },
      { codigo: "evolucao", nome: "Evolução", preco_avulso_centavos: null, preco_mensal_centavos: 11900, preco_anual_mensal_centavos: 9900 },
    ]);
    expect(c.avulso).toEqual({ nome: "Avaliação avulsa", por_ano: 80000, reavaliacoes: 4 });
    expect(c.planos[0]).toEqual({ codigo: "evolucao", nome: "Evolução", mensal_por_ano: 142800, anual_por_ano: 118800, economia_anual: 24000 });
  });

  it("data de vencimento em Brasília", () => {
    expect(diaMais(1, new Date("2026-12-12T02:00:00Z"))).toBe("2026-12-12");
  });
});
