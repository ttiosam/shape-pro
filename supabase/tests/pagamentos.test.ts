import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let planos: Record<string, string>;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

/** Simula o servidor registrando um checkout criado no gateway. */
async function checkout(usuario: string, plano: string, periodicidade: string, valor: number, credito = 0, assinaturaRef: string | null = null) {
  const id = randomUUID();
  const ref = `pay_${randomUUID().slice(0, 8)}`;
  await db.query("select core.registrar_checkout($1, $2, $3, 'teste', $4, $5, $6, $7)", [
    usuario,
    planos[plano],
    periodicidade,
    `cus_${usuario.slice(0, 8)}`,
    assinaturaRef,
    JSON.stringify({ ref, referencia_externa: id, valor_centavos: valor - credito, vencimento: "2026-12-15", url_fatura: "https://fatura.exemplo/1", metodo: "indefinido" }),
    credito,
  ]);
  return { id, ref };
}

const evento = (tipo: string, cobranca: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  db.query("select core.processar_evento_gateway($1, 'teste', $2, $3, '{}'::jsonb) as r", [
    `teste:${randomUUID()}`,
    tipo,
    JSON.stringify({ cobranca, ...extra }),
  ]);

const planoAtivo = (u: string) => como(db, u, async () => (await db.query("select * from core.plano_ativo()")).rows[0]);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  const r = await db.query("select codigo, id from core.plano");
  planos = Object.fromEntries(r.rows.map((l) => [l.codigo, l.id]));
});
afterAll(async () => {
  await db.end();
});

describe("checkout", () => {
  it("preparar valida plano, modalidade e quem já é assinante", async () => {
    const u = await criarUsuario(db);
    const p = await como(db, u, async () => (await q1("select * from core.preparar_checkout('evolucao', 'anual')")));
    expect(p).toMatchObject({ valor_centavos: 9900 * 12, credito_centavos: 0 });
    await expect(como(db, u, () => db.query("select * from core.preparar_checkout('evolucao', 'avulsa')"))).rejects.toThrow(/modalidade/);
    await expect(como(db, u, () => db.query("select * from core.preparar_checkout('inexistente', 'mensal')"))).rejects.toThrow(/indisponível/);
    await como(db, admin, () => db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [u]));
    // Manual não tem renovação no gateway, mas conta como plano ativo.
    await expect(como(db, u, () => db.query("select * from core.preparar_checkout('evolucao', 'mensal')"))).rejects.toThrow(/já tem um plano/);
  });

  it("o app do navegador não registra checkout nem processa eventos", async () => {
    const u = await criarUsuario(db);
    await expect(
      como(db, u, () => db.query("select core.processar_evento_gateway('x', 'teste', 'cobranca_paga', '{}'::jsonb, '{}'::jsonb)")),
    ).rejects.toThrow(/permission/);
    await expect(
      como(db, u, () => db.query("select core.registrar_checkout($1, $2, 'mensal', 'teste', 'c', null, '{}'::jsonb)", [u, planos.evolucao])),
    ).rejects.toThrow(/permission/);
  });
});

describe("webhook", () => {
  it("avulsa paga libera 30 dias e gera crédito; plano assinado depois usa o crédito e substitui a avulsa", async () => {
    const u = await criarUsuario(db);
    const av = await checkout(u, "avulsa", "avulsa", 20000);
    expect(await planoAtivo(u)).toBeUndefined();

    await evento("cobranca_paga", { ref: av.ref, referencia_externa: av.id, valor_centavos: 20000, vencimento: "2026-12-15", metodo: "pix" });
    const ativo = await planoAtivo(u);
    expect(ativo).toMatchObject({ plano_codigo: "avulsa", periodicidade: "avulsa" });
    const credito = await como(db, u, async () => (await q1("select core.credito_disponivel() as c")).c);
    expect(credito).toBe(20000);

    // Plano mensal de R$ 119: crédito aplicado até deixar R$ 5 na primeira cobrança.
    const prep = await como(db, u, async () => await q1("select * from core.preparar_checkout('evolucao', 'mensal')"));
    expect(prep.credito_centavos).toBe(20000);
    const pl = await checkout(u, "evolucao", "mensal", 11900, 11400, `sub_${u.slice(0, 6)}`);
    const pag = await q1("select valor_centavos, valor_original_centavos, credito_aplicado_centavos from core.pagamento where gateway_ref = $1", [pl.ref]);
    expect(pag).toEqual({ valor_centavos: 500, valor_original_centavos: 11900, credito_aplicado_centavos: 11400 });
    expect(await como(db, u, async () => (await q1("select core.credito_disponivel() as c")).c)).toBe(8600);

    await evento("cobranca_paga", { ref: pl.ref, assinatura_ref: `sub_${u.slice(0, 6)}`, valor_centavos: 500, vencimento: "2026-12-15", metodo: "cartao" });
    expect(await planoAtivo(u)).toMatchObject({ plano_codigo: "evolucao", periodicidade: "mensal" });
    const avulsa = await q1("select status from core.assinatura where id = $1", [av.id]);
    expect(avulsa.status).toBe("expirada");

    // Renovação: a cobrança nova recebe o resto do crédito; o app ajusta o valor no gateway.
    const ref2 = `pay_${randomUUID().slice(0, 8)}`;
    const { rows } = await evento("cobranca_criada", { ref: ref2, assinatura_ref: `sub_${u.slice(0, 6)}`, valor_centavos: 11900, vencimento: "2027-01-15" });
    expect(rows[0].r.ajustar_valor).toMatchObject({ ref: ref2, valor_centavos: 3300 });
    expect(await como(db, u, async () => (await q1("select core.credito_disponivel() as c")).c)).toBe(0);
  });

  it("é idempotente, aceita eventos fora de ordem e estende o acesso a cada pagamento", async () => {
    const u = await criarUsuario(db);
    const sub = `sub_${randomUUID().slice(0, 8)}`;
    const c = await checkout(u, "performance", "mensal", 22900, 0, sub);
    const id = `teste:${randomUUID()}`;
    const dados = JSON.stringify({ cobranca: { ref: c.ref, assinatura_ref: sub, valor_centavos: 22900, vencimento: "2026-12-15" } });
    await db.query("select core.processar_evento_gateway($1, 'teste', 'cobranca_paga', $2, '{}'::jsonb)", [id, dados]);
    const dup = await q1("select core.processar_evento_gateway($1, 'teste', 'cobranca_paga', $2, '{}'::jsonb) as r", [id, dados]);
    expect(dup.r).toEqual({ duplicado: true });
    const fim1 = (await planoAtivo(u)).fim as Date;

    // Paga antes de "criada" chegar.
    const ref2 = `pay_${randomUUID().slice(0, 8)}`;
    await evento("cobranca_paga", { ref: ref2, assinatura_ref: sub, valor_centavos: 22900, vencimento: "2027-01-15" });
    await evento("cobranca_criada", { ref: ref2, assinatura_ref: sub, valor_centavos: 22900, vencimento: "2027-01-15" });
    const fim2 = (await planoAtivo(u)).fim as Date;
    expect(fim2.getTime()).toBeGreaterThan(fim1.getTime());
    const pag = await q1("select status from core.pagamento where gateway_ref = $1", [ref2]);
    expect(pag.status).toBe("pago");
    const avisos = await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and tipo = 'pagamento'", [u]);
    expect(avisos.n).toBe(2);
  });

  it("vencida avisa sem cortar o acesso; cancelamento mantém até o fim; estorno corta", async () => {
    const u = await criarUsuario(db);
    const sub = `sub_${randomUUID().slice(0, 8)}`;
    const c = await checkout(u, "evolucao", "mensal", 11900, 0, sub);
    await evento("cobranca_paga", { ref: c.ref, assinatura_ref: sub, valor_centavos: 11900, vencimento: "2026-12-15" });
    const ref2 = `pay_${randomUUID().slice(0, 8)}`;
    await evento("cobranca_vencida", { ref: ref2, assinatura_ref: sub, valor_centavos: 11900, vencimento: "2027-01-15" });
    expect(await planoAtivo(u)).toBeDefined();
    const aviso = await q1("select titulo from engajamento.notificacao where usuario_id = $1 and chave like 'vencido:%'", [u]);
    expect(aviso.titulo).toBe("Pagamento do plano em aberto");

    await evento("ignorado", {}, {});
    await db.query("select core.processar_evento_gateway($1, 'teste', 'assinatura_cancelada', $2, '{}'::jsonb)", [
      `teste:${randomUUID()}`,
      JSON.stringify({ assinatura_ref: sub, cobranca: { referencia_externa: c.id } }),
    ]);
    const ativo = await planoAtivo(u);
    expect(ativo.renovacao_cancelada_em).not.toBeNull();
    const rec = await como(db, u, async () => (await db.query("select * from core.assinatura_recorrente()")).rowCount);
    expect(rec).toBe(0);

    await evento("cobranca_estornada", { ref: c.ref, assinatura_ref: sub, valor_centavos: 11900 });
    expect(await planoAtivo(u)).toBeUndefined();
  });

  it("cobrança removida devolve o crédito aplicado", async () => {
    const u = await criarUsuario(db);
    const av = await checkout(u, "avulsa", "avulsa", 20000);
    await evento("cobranca_paga", { ref: av.ref, referencia_externa: av.id, valor_centavos: 20000 });
    const sub = `sub_${randomUUID().slice(0, 8)}`;
    const pl = await checkout(u, "performance", "mensal", 22900, 20000, sub);
    expect(await como(db, u, async () => (await q1("select core.credito_disponivel() as c")).c)).toBe(0);
    await evento("cobranca_removida", { ref: pl.ref, assinatura_ref: sub });
    expect(await como(db, u, async () => (await q1("select core.credito_disponivel() as c")).c)).toBe(20000);
  });

  it("titular vê as próprias cobranças e créditos; outro usuário não", async () => {
    const u = await criarUsuario(db);
    const outro = await criarUsuario(db);
    await checkout(u, "evolucao", "mensal", 11900, 0, `sub_${randomUUID().slice(0, 8)}`);
    const meus = await como(db, u, async () => (await db.query("select * from core.pagamento")).rowCount);
    const dele = await como(db, outro, async () => (await db.query("select * from core.pagamento")).rowCount);
    expect(meus).toBe(1);
    expect(dele).toBe(0);
    await expect(como(db, u, () => db.query("select * from core.evento_gateway"))).rejects.toThrow(/permission/);
  });
});
