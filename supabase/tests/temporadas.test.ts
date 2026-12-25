import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let atendente: string;
let lojaA: string;
let lojaB: string;
let temporada: string;
let produto: string;

const q1 = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows[0];
const ver = (u: string, t: string | null = null) => como(db, u, async () => (await q1("select loja.ver_temporada($1) as t", [t])).t);

async function cliente(plano?: string) {
  const id = await criarUsuario(db, { nome: "Cliente Fictício" });
  if (plano) await como(db, admin, () => db.query("select core.ativar_assinatura_manual($1, $2, 'mensal')", [id, plano]));
  return id;
}
/** Lançamento geral daqui a N dias (negativo = já abriu). */
const abrirEm = (dias: number) =>
  db.query("update loja.produto_temporada set abre_geral = now() + make_interval(days => $2) where id = $1", [produto, dias]);
const estoque = (n: number) => db.query("update loja.produto_tamanho set quantidade = $2 where produto_id = $1", [produto, n]);
const reservar = (u: string, tam = "M", l = lojaA) =>
  como(db, u, async () => (await q1("select loja.reservar($1, $2, $3) as c", [produto, tam, l])).c as string);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  atendente = await criarUsuario(db);
  lojaA = (await q1("insert into core.loja (nome) values ('Temporada A') returning id")).id;
  lojaB = (await q1("insert into core.loja (nome) values ('Temporada B') returning id")).id;
  await como(db, admin, () => db.query("select core.definir_papel($1, 'atendente')", [atendente]));
  await db.query("insert into core.atendente_loja (usuario_id, loja_id) values ($1, $2), ($1, $3)", [atendente, lojaA, lojaB]);
  temporada = (await q1("select id from loja.temporada where numero = 1")).id;
  produto = (await q1("select id from loja.produto_temporada where temporada_id = $1", [temporada])).id;
  await db.query("update loja.temporada set inicio = current_date - 10, fim = current_date + 60 where id = $1", [temporada]);
  await db.query("update loja.produto_temporada set preco_centavos = 9900 where id = $1", [produto]);
  // Nos testes os planos entram depois das migrações.
  await db.query(
    "insert into loja.acesso_antecipado select $1, id, case codigo when 'performance' then 7 else 4 end from core.plano where codigo in ('performance', 'evolucao')",
    [produto],
  );
});
afterAll(async () => {
  await db.end();
});

describe("temporada", () => {
  it("rascunho só aparece para o admin; cliente não publica nem lê as tabelas", async () => {
    const c = await cliente();
    expect(await ver(c)).toBeNull();
    expect(await ver(c, temporada)).toBeNull();
    expect((await ver(admin, temporada)).nome).toBe("Em Movimento");
    await expect(como(db, c, () => db.query("select loja.publicar_temporada($1, true)", [temporada]))).rejects.toThrow(/administradores/);
    expect((await como(db, c, () => db.query("select * from loja.temporada"))).rowCount).toBe(0);
    await expect(como(db, c, () => db.query("select loja.fazer_pre_save($1, 'M')", [produto]))).rejects.toThrow(/indisponível/);
    await como(db, admin, () => db.query("select loja.publicar_temporada($1, true)", [temporada]));
    expect((await ver(c)).numero).toBe(1);
  });

  it("vale sem produto: conteúdos livres aparecem na ordem, e só o admin mexe neles", async () => {
    const t = (await q1("insert into loja.temporada (numero, nome, inicio, fim) values (99, 'Só Evento', current_date + 200, current_date + 260) returning id")).id;
    const novo = (titulo: string, ordem: number, link: string | null = null) =>
      db.query("insert into loja.conteudo_temporada (temporada_id, titulo, ordem, link_url) values ($1, $2, $3, $4)", [t, titulo, ordem, link]);
    await como(db, admin, () => novo("Segundo", 2));
    await como(db, admin, () => novo("Primeiro", 1, "https://exemplo.test"));
    await expect(novo("Link ruim", 3, "javascript:alert(1)")).rejects.toThrow(/link_url/);
    const c = await cliente();
    await expect(como(db, c, () => novo("Invasor", 4))).rejects.toThrow(/row-level security/);
    expect(await ver(c, t)).toBeNull();
    await como(db, admin, () => db.query("select loja.publicar_temporada($1, true)", [t]));
    const v = await ver(c, t);
    expect(v.conteudos.map((x: { titulo: string }) => x.titulo)).toEqual(["Primeiro", "Segundo"]);
    expect(v.produtos).toEqual([]);
    await db.query("delete from loja.temporada where id = $1", [t]);
  });

  it("banner: o trecho em vídeo só sai quando o admin escolhe vídeo", async () => {
    await db.query("update loja.temporada set banner_path = 'a.jpg', banner_video_path = 'a.mp4' where id = $1", [temporada]);
    expect(await ver(admin, temporada)).toMatchObject({ banner_path: "a.jpg", banner_video_path: "a.mp4" });
    await db.query("update loja.temporada set banner_tipo = 'imagem' where id = $1", [temporada]);
    expect(await ver(admin, temporada)).toMatchObject({ banner_path: "a.jpg", banner_video_path: null });
    await db.query("update loja.temporada set banner_tipo = 'video', banner_path = null, banner_video_path = null where id = $1", [temporada]);
  });

  it("cada plano abre no seu dia", async () => {
    await abrirEm(5);
    await estoque(10);
    const [perf, evo, sem] = [await cliente("performance"), await cliente("evolucao"), await cliente()];
    expect((await ver(perf)).produtos[0].aberto).toBe(true);
    expect((await ver(evo)).produtos[0].aberto).toBe(false);
    expect((await ver(sem)).produtos[0].aberto).toBe(false);
    expect(await reservar(perf)).toMatch(/^R[A-Z2-9]{9}$/);
    await expect(reservar(evo)).rejects.toThrow(/não abriu/);
    await abrirEm(3);
    await reservar(evo);
    await expect(reservar(sem)).rejects.toThrow(/não abriu/);
    await abrirEm(-1);
    await reservar(sem);
  });

  it("sem data ou sem preço nada abre", async () => {
    const c = await cliente("performance");
    await db.query("update loja.produto_temporada set abre_geral = null where id = $1", [produto]);
    expect((await ver(c)).produtos[0].aberto).toBe(false);
    await expect(reservar(c)).rejects.toThrow(/não abriu/);
  });
});

describe("pré-save", () => {
  it("troca o tamanho e avisa uma vez, só quando abre para o plano", async () => {
    await abrirEm(5);
    const [perf, sem] = [await cliente("performance"), await cliente()];
    for (const u of [perf, sem])
      await como(db, u, async () => {
        await db.query("select loja.fazer_pre_save($1, 'P')", [produto]);
        await db.query("select loja.fazer_pre_save($1, 'G')", [produto]);
      });
    expect((await ver(perf)).produtos[0].pre_save).toBe("G");
    await db.query("select loja.processar_temporadas()");
    await db.query("select loja.processar_temporadas()");
    const avisos = async (u: string) => (await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and chave like 'temporada_abriu%'", [u])).n;
    expect(await avisos(perf)).toBe(1);
    expect(await avisos(sem)).toBe(0);
    await abrirEm(-1);
    await db.query("select loja.processar_temporadas()");
    expect(await avisos(sem)).toBe(1);
  });

  it("recusa tamanho que não existe e quem não é cliente", async () => {
    const c = await cliente();
    await expect(como(db, c, () => db.query("select loja.fazer_pre_save($1, 'XXL')", [produto]))).rejects.toThrow(/tamanho/);
    await expect(como(db, atendente, () => db.query("select loja.fazer_pre_save($1, 'M')", [produto]))).rejects.toThrow(/clientes/);
  });
});

describe("reserva", () => {
  beforeAll(async () => {
    await db.query("delete from loja.reserva");
    await abrirEm(-1);
  });

  it("respeita limite por pessoa e estoque; vencida ou cancelada devolve a peça", async () => {
    await estoque(1);
    const [a, b] = [await cliente(), await cliente()];
    await reservar(a, "P");
    await expect(reservar(a, "M")).rejects.toThrow(/limite/);
    await expect(reservar(b, "P")).rejects.toThrow(/esgotou/);
    await db.query("update loja.reserva set valida_ate = now() - interval '1 minute' where usuario_id = $1", [a]);
    await reservar(b, "P");
    await db.query("select loja.processar_temporadas()");
    expect((await q1("select status from loja.reserva where usuario_id = $1", [a])).status).toBe("vencida");
    const { id } = await q1("select id from loja.reserva where usuario_id = $1", [b]);
    await expect(como(db, a, () => db.query("select loja.cancelar_reserva($1)", [id]))).rejects.toThrow(/não encontrada/);
    await como(db, b, () => db.query("select loja.cancelar_reserva($1)", [id]));
    await reservar(a, "P");
  });

  it("duas pessoas ao mesmo tempo não levam a última peça", async () => {
    const [a, b] = [await cliente(), await cliente()];
    const outro = await conectar();
    const tentar = (c: pg.Client, u: string) => como(c, u, () => c.query("select loja.reservar($1, 'GG', $2)", [produto, lojaA]));
    const r = await Promise.allSettled([tentar(db, a), tentar(outro, b)]);
    await outro.end();
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("unidades do acesso antecipado têm teto próprio", async () => {
    await db.query("delete from loja.reserva");
    await estoque(10);
    await abrirEm(2);
    await db.query("update loja.produto_temporada set unidades_antecipadas = 1 where id = $1", [produto]);
    await reservar(await cliente("performance"));
    const b = await cliente("performance");
    await expect(reservar(b)).rejects.toThrow(/antecipado acabaram/);
    await abrirEm(-1);
    await reservar(b);
    await db.query("update loja.produto_temporada set unidades_antecipadas = null where id = $1", [produto]);
  });

  it("caixa entrega uma vez, só na loja certa; cliente não consulta", async () => {
    const c = await cliente("evolucao");
    const cod = await reservar(c);
    const consulta = (await como(db, atendente, () => q1("select loja.consultar_reserva($1, $2) as r", [cod, lojaA]))).r;
    expect(consulta).toMatchObject({ encontrado: true, tamanho: "M", preco_centavos: 9900, status: "ativa", loja_valida: true, cliente: "Cliente" });
    await expect(como(db, c, () => db.query("select loja.consultar_reserva($1, $2)", [cod, lojaA]))).rejects.toThrow(/atendente/);
    await expect(como(db, atendente, () => db.query("select loja.entregar_reserva($1, $2)", [cod, lojaB]))).rejects.toThrow(/outra loja/);
    await como(db, atendente, () => db.query("select loja.entregar_reserva($1, $2)", [cod, lojaA]));
    await expect(como(db, atendente, () => db.query("select loja.entregar_reserva($1, $2)", [cod, lojaA]))).rejects.toThrow(/já retirada/);
    await expect(reservar(c)).rejects.toThrow(/limite/);
    const r = (await como(db, admin, () => q1("select loja.resumo_produto_temporada($1) as r", [produto]))).r;
    expect(r.retiradas).toBe(1);
  });
});

describe("missões e LGPD", () => {
  it("selo sai com todas as missões, e entra nas conquistas e na exportação", async () => {
    const c = await cliente();
    await db.query("update loja.temporada set missao_treinos = 2, missao_semanas = null where id = $1", [temporada]);
    const treino = async (diasAtras: number) => {
      const id = randomUUID();
      await db.query("set session_replication_role = replica");
      await db.query(
        `insert into saude.execucao_treino (id, aluno_id, treino_id, iniciada_em, concluida_em, duracao_s)
         values ($1, $2, $3, now() - make_interval(days => $4, hours => 1), now() - make_interval(days => $4), 3600)`,
        [id, c, randomUUID(), diasAtras],
      );
      await db.query("set session_replication_role = origin");
    };
    await treino(1);
    await db.query("select loja.verificar_selo($1)", [c]);
    expect((await ver(c)).selo_em).toBeNull();
    await treino(2);
    await db.query("select loja.verificar_selo($1)", [c]);
    const t = await ver(c);
    expect(t.selo_em).not.toBeNull();
    expect(t.missoes).toMatchObject({ treinos: 2, treinos_meta: 2 });
    const conquistas = (await como(db, c, () => db.query("select * from engajamento.minhas_conquistas_compartilhaveis()"))).rows;
    expect(conquistas.some((x) => x.tipo === "temporada")).toBe(true);
    await como(db, c, () => db.query("select engajamento.publicar_conquista($1)", [`temporada:${temporada}`]));
    const dados = (await como(db, c, () => q1("select core.exportar_meus_dados() as d"))).d.dados;
    expect(dados.temporadas.selos).toHaveLength(1);
    expect(dados.cadastro).toBeTruthy();
  });
});
