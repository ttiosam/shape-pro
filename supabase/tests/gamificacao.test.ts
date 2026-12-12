import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let atendente: string;
let lojaA: string;
let lojaB: string;
let contador = 300000;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoAdmin = <T>(fn: () => Promise<T>) => como(db, admin, fn);

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await comoAdmin(() => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

/** Aluno vinculado ao profissional, com plano (opcional) e um treino publicado. */
async function novoAluno(plano: string | null = "evolucao") {
  const id = await criarUsuario(db, { nome: `Aluno Gamificado ${contador++}` });
  await comoAdmin(async () => {
    await db.query("select core.vincular_aluno($1, $2)", [id, prof]);
    if (plano) await db.query("select core.ativar_assinatura_manual($1, $2, 'mensal')", [id, plano]);
  });
  const ex = (await db.query("select id from treino.exercicio order by nome limit 1")).rows[0].id as string;
  const treino = await como(db, prof, async () => {
    const { id: prog } = await q1("select saude.criar_programa($1, 'Programa') as id", [id]);
    await db.query("select saude.salvar_programa($1, $2)", [
      prog,
      JSON.stringify({
        nome: "Programa",
        treinos: [{ nome: "A", dias_semana: [1], exercicios: [{ exercicio_id: ex, series: 2, repeticoes: "10", carga_kg: 20, descanso_s: 60 }] }],
        aerobicos: [],
      }),
    ]);
    await db.query("select saude.publicar_programa($1)", [prog]);
    const p = await q1("select saude.ler_programa($1) as p", [prog]);
    return { id: p.p.treinos[0].id as string, exercicio: p.p.treinos[0].exercicios[0].id as string };
  });
  return { id, treino };
}

/** Executa o treino com início `minutosAtras` e conclusão `concluidaHa` atrás. */
async function treinar(
  aluno: { id: string; treino: { id: string; exercicio: string } },
  minutosAtras: number,
  concluidaHa = "0 minutes",
) {
  const exec = randomUUID();
  await como(db, aluno.id, async () => {
    await db.query("select saude.iniciar_execucao($1, $2, now() - $3::interval - make_interval(mins => $4))", [
      exec,
      aluno.treino.id,
      concluidaHa,
      minutosAtras,
    ]);
    await db.query("select saude.registrar_serie($1, $2, 1, 10, 20)", [exec, aluno.treino.exercicio]);
    await db.query("select saude.concluir_execucao($1, now() - $2::interval)", [exec, concluidaHa]);
  });
  return exec;
}

const saldo = async (u: string) => (await q1("select engajamento.saldo_coins($1) as s", [u])).s as number;
const xp = async (u: string) => (await q1("select engajamento.xp_total($1) as x", [u])).x as number;

async function avaliacaoAssinada(aluno: string): Promise<string> {
  return como(db, prof, async () => {
    const { id } = await q1("select saude.criar_avaliacao($1) as id", [aluno]);
    await db.query("select saude.salvar_teste($1, 'antropometria', $2)", [id, JSON.stringify([{ campo: "massa", valor: 80 }])]);
    await db.query("select saude.assinar_avaliacao($1)", [id]);
    return id as string;
  });
}

async function comConfig<T>(sql: string, fn: () => Promise<T>): Promise<T> {
  await db.query(`update engajamento.config_gamificacao set ${sql}`);
  try {
    return await fn();
  } finally {
    await db.query("update engajamento.config_gamificacao set meta_semanal = 3, teto_mensal_coins = 300");
  }
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await comoAdmin(() => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  await como(db, rt, () => db.query("select saude.aprovar('teste', 'antropometria')"));
  prof = await profissionalAtivo();
  atendente = await criarUsuario(db, { nome: "Atendente Fictícia" });
  lojaA = (await q1("insert into core.loja (nome) values ('Loja Teste A') returning id")).id;
  lojaB = (await q1("insert into core.loja (nome) values ('Loja Teste B') returning id")).id;
  await comoAdmin(() => db.query("select core.definir_papel($1, 'atendente')", [atendente]));
  await db.query("insert into core.atendente_loja (usuario_id, loja_id) values ($1, $2)", [atendente, lojaA]);
});
afterAll(async () => {
  await db.end();
});

describe("pontos por constância", () => {
  it("treino pontua uma vez por dia e só com a duração mínima", async () => {
    const a = await novoAluno();
    await treinar(a, 5);
    expect(await saldo(a.id)).toBe(0);
    await treinar(a, 40);
    expect(await saldo(a.id)).toBe(10);
    expect(await xp(a.id)).toBe(10);
    await treinar(a, 50);
    expect(await saldo(a.id)).toBe(10);
  });

  it("treino lançado com data antiga não pontua", async () => {
    const a = await novoAluno();
    await treinar(a, 60, "5 days");
    expect(await saldo(a.id)).toBe(0);
  });

  it("semana com a meta de treinos dá o bônus uma vez", async () => {
    const a = await novoAluno();
    await comConfig("meta_semanal = 1", async () => {
      await treinar(a, 30);
      await treinar(a, 30);
    });
    expect(await saldo(a.id)).toBe(35);
    const { n } = await q1("select count(*)::int as n from engajamento.ledger_xp where usuario_id = $1 and evento = 'semana_meta'", [a.id]);
    expect(n).toBe(1);
  });

  it("avaliação inicial e reavaliação no prazo pontuam; fora do prazo não", async () => {
    const a = await novoAluno();
    await avaliacaoAssinada(a.id);
    expect(await saldo(a.id)).toBe(50);
    await avaliacaoAssinada(a.id);
    expect(await saldo(a.id)).toBe(150);

    const b = await novoAluno();
    const primeira = await avaliacaoAssinada(b.id);
    await db.query("set session_replication_role = replica");
    await db.query("update saude.avaliacao set assinada_em = now() - interval '200 days' where id = $1", [primeira]);
    await db.query("set session_replication_role = origin");
    await avaliacaoAssinada(b.id);
    expect(await saldo(b.id)).toBe(50);
  });

  it("só clientes pontuam", async () => {
    const r = await q1("select engajamento.pontuar($1, 'desafio', 'x') as c", [prof]);
    expect(r.c).toBe(0);
    expect(await xp(prof)).toBe(0);
  });

  it("teto mensal limita os coins, mas não a indicação", async () => {
    const a = await novoAluno();
    expect((await q1("select engajamento.pontuar($1, 'desafio', 'd1', 200, 200) as c", [a.id])).c).toBe(200);
    expect((await q1("select engajamento.pontuar($1, 'desafio', 'd2', 200, 200) as c", [a.id])).c).toBe(100);
    expect((await q1("select engajamento.pontuar($1, 'desafio', 'd3', 200, 200) as c", [a.id])).c).toBe(0);
    expect((await q1("select engajamento.pontuar($1, 'indicacao', 'i1') as c", [a.id])).c).toBe(300);
    expect(await saldo(a.id)).toBe(600);
    // XP não tem teto.
    expect(await xp(a.id)).toBe(900);
    // Duplicidade: mesmo evento e referência não pontuam de novo.
    expect((await q1("select engajamento.pontuar($1, 'indicacao', 'i1') as c", [a.id])).c).toBe(0);
  });

  it("subir de nível avisa o aluno", async () => {
    const a = await novoAluno();
    await db.query("select engajamento.pontuar($1, 'desafio', 'n1', 0, 1000)", [a.id]);
    const c = await como(db, a.id, () => q1("select engajamento.minhas_conquistas() as c"));
    expect(c.c).toMatchObject({ xp: 1000, nivel: "Consistente" });
    const n = await q1("select titulo from engajamento.notificacao where usuario_id = $1 and titulo like 'Novo nível%'", [a.id]);
    expect(n.titulo).toBe("Novo nível: Consistente");
  });
});

describe("extrato", () => {
  it("é imutável", async () => {
    const a = await novoAluno();
    await db.query("select engajamento.pontuar($1, 'desafio', 'imut')", [a.id]);
    await expect(db.query("update engajamento.ledger_coins set valor = 999 where usuario_id = $1", [a.id])).rejects.toThrow(/imutável/);
    await expect(db.query("delete from engajamento.ledger_xp where usuario_id = $1", [a.id])).rejects.toThrow(/imutável/);
  });

  it("coins vencem em ordem de chegada, uma única vez", async () => {
    const a = await novoAluno();
    await db.query(
      `insert into engajamento.ledger_coins (usuario_id, origem, evento, referencia, valor, expira_em, criado_em)
       values ($1, 'evento', 'desafio', 'velho', 100, now() - interval '1 day', now() - interval '13 months'),
              ($1, 'evento', 'desafio', 'novo', 50, now() + interval '11 months', now() - interval '1 month')`,
      [a.id],
    );
    await db.query("insert into engajamento.ledger_coins (usuario_id, origem, valor) values ($1, 'resgate', -30)", [a.id]);
    expect(await saldo(a.id)).toBe(50);
    await db.query("select engajamento.expirar_coins()");
    await db.query("select engajamento.expirar_coins()");
    const { s } = await q1("select sum(valor)::int as s from engajamento.ledger_coins where usuario_id = $1 and origem = 'expiracao'", [a.id]);
    expect(s).toBe(-70);
    expect(await saldo(a.id)).toBe(50);
  });

  it("o aluno vê só o próprio extrato", async () => {
    const a = await novoAluno();
    const b = await novoAluno();
    await db.query("select engajamento.pontuar($1, 'desafio', 'meu')", [a.id]);
    const linhas = await como(db, b.id, async () => (await db.query("select * from engajamento.ledger_coins")).rows);
    expect(linhas.every((l) => l.usuario_id === b.id)).toBe(true);
    expect(await como(db, b.id, () => q1("select engajamento.saldo_coins($1) as s", [a.id]))).toEqual({ s: null });
  });
});

describe("antifraude", () => {
  it("admin estorna um lançamento uma vez, com motivo e registro", async () => {
    const a = await novoAluno();
    await db.query("select engajamento.pontuar($1, 'desafio', 'fraude')", [a.id]);
    const { id } = await q1("select id from engajamento.ledger_coins where usuario_id = $1", [a.id]);
    await expect(como(db, a.id, () => db.query("select engajamento.estornar_lancamento($1, 'motivo qualquer')", [id]))).rejects.toThrow(
      /administradores/,
    );
    await comoAdmin(() => db.query("select engajamento.estornar_lancamento($1, 'Treinos duplicados')", [id]));
    expect(await saldo(a.id)).toBe(0);
    expect(await xp(a.id)).toBe(0);
    await expect(comoAdmin(() => db.query("select engajamento.estornar_lancamento($1, 'De novo aqui')", [id]))).rejects.toThrow(
      /já estornado/,
    );
    const log = await q1("select acao from core.log_auditoria where alvo_id = $1 and acao = 'estornar_pontos'", [a.id]);
    expect(log).toBeDefined();
  });

  it("usuário bloqueado não pontua e aparece na revisão", async () => {
    const a = await novoAluno();
    await comoAdmin(() => db.query("select engajamento.bloquear_pontos($1, 'Revisão de treinos')", [a.id]));
    expect((await q1("select engajamento.pontuar($1, 'desafio', 'b1') as c", [a.id])).c).toBe(0);
    const lista = await comoAdmin(async () => (await db.query("select * from engajamento.revisao_antifraude()")).rows);
    expect(lista.find((l) => l.usuario_id === a.id)).toMatchObject({ bloqueado: true });
    await comoAdmin(() => db.query("select engajamento.bloquear_pontos($1, 'Liberado', false)", [a.id]));
    expect((await q1("select engajamento.pontuar($1, 'desafio', 'b2') as c", [a.id])).c).toBe(50);
  });
});

describe("desafios e indicação", () => {
  it("desafio de constância concluído pontua uma vez", async () => {
    const a = await novoAluno();
    const { id } = await comoAdmin(() =>
      q1(
        `insert into engajamento.desafio (titulo, meta_treinos, coins, xp, inicio, fim, criado_por)
         values ('Dois dias de treino', 1, 40, 40, current_date - 1, current_date + 7, $1) returning id`,
        [admin],
      ),
    );
    await como(db, a.id, () => db.query("select engajamento.participar_desafio($1)", [id]));
    expect(await saldo(a.id)).toBe(0);
    await treinar(a, 30);
    expect(await saldo(a.id)).toBe(50);
    await como(db, a.id, () => db.query("select engajamento.participar_desafio($1)", [id]));
    expect(await saldo(a.id)).toBe(50);
    await expect(como(db, prof, () => db.query("select engajamento.participar_desafio($1)", [id]))).rejects.toThrow(/clientes/);
  });

  it("indicação pontua quem indicou quando o indicado assina um plano", async () => {
    const indicador = await novoAluno();
    const indicado = await novoAluno(null);
    const codigo = (await como(db, indicador.id, () => q1("select engajamento.meu_codigo_indicacao() as c"))).c as string;
    expect(codigo).toMatch(/^[A-Z2-9]{6}$/);
    await expect(como(db, indicador.id, () => db.query("select engajamento.informar_indicacao($1)", [codigo]))).rejects.toThrow(/inválido/);
    await como(db, indicado.id, () => db.query("select engajamento.informar_indicacao($1)", [codigo.toLowerCase()]));
    await expect(como(db, indicado.id, () => db.query("select engajamento.informar_indicacao($1)", [codigo]))).rejects.toThrow(/já informou/);

    await comoAdmin(() => db.query("select core.ativar_assinatura_manual($1, 'avulsa', 'avulsa')", [indicado.id]));
    expect(await saldo(indicador.id)).toBe(0);
    await comoAdmin(() => db.query("select core.ativar_assinatura_manual($1, 'evolucao', 'mensal')", [indicado.id]));
    expect(await saldo(indicador.id)).toBe(300);
  });
});

describe("loja", () => {
  let recompensa: string;
  beforeAll(async () => {
    recompensa = (
      await comoAdmin(() =>
        q1(
          `insert into loja.recompensa (nome, tipo, valor, custo_coins, estoque, validade_cupom_dias)
           values ('10% em um suplemento', 'desconto_pct', 10, 40, 5, 30) returning id`,
        ),
      )
    ).id;
  });

  it("resgate exige plano ativo e saldo", async () => {
    const semPlano = await novoAluno(null);
    await db.query("select engajamento.pontuar($1, 'desafio', 'x', 100, 0)", [semPlano.id]);
    await expect(como(db, semPlano.id, () => db.query("select loja.resgatar($1)", [recompensa]))).rejects.toThrow(/plano ativo/);
    const pobre = await novoAluno();
    await expect(como(db, pobre.id, () => db.query("select loja.resgatar($1)", [recompensa]))).rejects.toThrow(/insuficiente/);
  });

  it("cupom de uso único validado pelo atendente da loja, sem dado de saúde", async () => {
    const a = await novoAluno("performance");
    await avaliacaoAssinada(a.id); // 50 coins
    const codigo = (await como(db, a.id, () => q1("select loja.resgatar($1) as c", [recompensa]))).c as string;
    expect(codigo).toMatch(/^[A-Z2-9]{8}$/);
    expect(await saldo(a.id)).toBe(10);
    expect((await q1("select estoque from loja.recompensa where id = $1", [recompensa])).estoque).toBe(4);

    await expect(como(db, atendente, () => db.query("select loja.consultar_codigo($1, $2)", [codigo, lojaB]))).rejects.toThrow(
      /atendente desta loja/,
    );
    await expect(como(db, a.id, () => db.query("select loja.consultar_codigo($1, $2)", [codigo, lojaA]))).rejects.toThrow();
    const r = (await como(db, atendente, () => q1("select loja.consultar_codigo($1, $2) as r", [codigo.toLowerCase(), lojaA]))).r;
    expect(r).toMatchObject({ encontrado: true, tipo: "cupom", status: "ativo", plano: "Performance", desconto_pct: 10 });
    expect(r.cliente).toBe("Aluno");
    expect(Object.keys(r).some((k) => /massa|avalia|saude|peso/.test(k))).toBe(false);

    await como(db, atendente, () => db.query("select loja.validar_cupom($1, $2)", [codigo, lojaA]));
    await expect(como(db, atendente, () => db.query("select loja.validar_cupom($1, $2)", [codigo, lojaA]))).rejects.toThrow(/já usado/);
    const log = await q1("select count(*)::int as n from core.log_auditoria where ator_id = $1 and acao = 'validar_cupom'", [atendente]);
    expect(log.n).toBe(1);
  });

  it("cancelar cupom devolve os coins e o estoque", async () => {
    const a = await novoAluno();
    await db.query("select engajamento.pontuar($1, 'desafio', 'c', 40, 0)", [a.id]);
    await como(db, a.id, () => db.query("select loja.resgatar($1)", [recompensa]));
    expect(await saldo(a.id)).toBe(0);
    const { id } = await q1("select id from loja.cupom where usuario_id = $1", [a.id]);
    const outro = await novoAluno();
    await expect(como(db, outro.id, () => db.query("select loja.cancelar_cupom($1)", [id]))).rejects.toThrow(/não encontrado/);
    await como(db, a.id, () => db.query("select loja.cancelar_cupom($1)", [id]));
    expect(await saldo(a.id)).toBe(40);
  });

  it("cartão de membro mostra plano e desconto", async () => {
    const a = await novoAluno("evolucao");
    const cartao = (await como(db, a.id, () => q1("select loja.meu_cartao_membro() as c"))).c as string;
    expect(cartao).toMatch(/^M[A-Z2-9]{9}$/);
    expect((await como(db, a.id, () => q1("select loja.meu_cartao_membro() as c"))).c).toBe(cartao);
    const r = (await como(db, atendente, () => q1("select loja.consultar_codigo($1, $2) as r", [cartao, lojaA]))).r;
    expect(r).toMatchObject({ tipo: "membro", assinatura_ativa: true, plano: "Evolução", desconto_pct: 5 });
  });
});
