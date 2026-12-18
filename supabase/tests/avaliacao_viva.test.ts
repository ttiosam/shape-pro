import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

// M1 (loja de referência) e M2 (avaliação física viva) do plano dos 9 diferenciais.

let db: pg.Client;
let admin: string;
let prof: string;
let lojaA: string;
let lojaB: string;
let lojaInativa: string;
let contador = 860000;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoAdmin = <T>(fn: () => Promise<T>) => como(db, admin, fn);

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof Viva ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await comoAdmin(() => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

async function novoAluno(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Aluno Viva ${contador++}` });
  await comoAdmin(async () => {
    await db.query("select core.vincular_aluno($1, $2)", [id, prof]);
    await db.query("select core.ativar_assinatura_manual($1, 'evolucao', 'mensal')", [id]);
  });
  return id;
}

async function avaliacaoAssinada(aluno: string, origem = "presencial"): Promise<string> {
  return como(db, prof, async () => {
    const { id } = await q1("select saude.criar_avaliacao($1, null, $2) as id", [aluno, origem]);
    await db.query("select saude.salvar_teste($1, 'antropometria', $2)", [id, JSON.stringify([{ campo: "massa", valor: 80 }])]);
    await db.query("select saude.assinar_avaliacao($1)", [id]);
    return id as string;
  });
}

async function publicarPrograma(aluno: string): Promise<string> {
  const ex = (await db.query("select id from treino.exercicio order by nome limit 1")).rows[0].id as string;
  return como(db, prof, async () => {
    const { id } = await q1("select saude.criar_programa($1, 'Programa') as id", [aluno]);
    await db.query("select saude.salvar_programa($1, $2)", [
      id,
      JSON.stringify({
        nome: "Programa",
        treinos: [{ nome: "A", dias_semana: [1], exercicios: [{ exercicio_id: ex, series: 2, repeticoes: "10", carga_kg: 20, descanso_s: 60 }] }],
        aerobicos: [],
      }),
    ]);
    await db.query("select saude.publicar_programa($1)", [id]);
    return id as string;
  });
}

const saldo = async (u: string) => (await q1("select engajamento.saldo_coins($1) as s", [u])).s as number;
const amanha = () => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  const rt = await profissionalAtivo();
  await comoAdmin(() => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  await como(db, rt, () => db.query("select saude.aprovar('teste', 'antropometria')"));
  prof = await profissionalAtivo();
  lojaA = (await q1("insert into core.loja (nome, cidade, uf) values ('Loja Viva A', 'Fortaleza', 'CE') returning id")).id;
  lojaB = (await q1("insert into core.loja (nome, cidade, uf) values ('Loja Viva B', 'Sobral', 'CE') returning id")).id;
  lojaInativa = (await q1("insert into core.loja (nome, ativa) values ('Loja Fechada', false) returning id")).id;
});
afterAll(async () => {
  await db.end();
});

describe("pontos do treino", () => {
  it("treino concluído vale 8 coins e 10 XP", async () => {
    const r = await q1("select coins, xp from engajamento.regra_pontos where evento = 'treino_concluido'");
    expect(r).toEqual({ coins: 8, xp: 10 });
  });
});

describe("loja de referência", () => {
  it("o aluno escolhe a própria loja e só troca de novo depois de 30 dias", async () => {
    const a = await novoAluno();
    await como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaA]));
    expect((await q1("select loja_referencia_id from core.usuario where id = $1", [a])).loja_referencia_id).toBe(lojaA);
    await expect(como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaB]))).rejects.toThrow(/30 dias/);
    await db.query("update core.usuario set loja_referencia_em = now() - interval '31 days' where id = $1", [a]);
    await como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaB]));
    expect((await q1("select loja_referencia_id from core.usuario where id = $1", [a])).loja_referencia_id).toBe(lojaB);
  });

  it("recusa loja inativa e escrita direta na coluna", async () => {
    const a = await novoAluno();
    await expect(como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaInativa]))).rejects.toThrow(/inativa/);
    await expect(
      como(db, a, () => db.query("update core.usuario set loja_referencia_id = $1 where id = $2", [lojaA, a])),
    ).rejects.toThrow(/permission denied/);
  });

  it("o profissional registra a loja só quando o aluno ainda não tem; o aluno troca sem esperar", async () => {
    const a = await novoAluno();
    await como(db, prof, () => db.query("select core.definir_loja_referencia($1, $2)", [lojaA, a]));
    await expect(como(db, prof, () => db.query("select core.definir_loja_referencia($1, $2)", [lojaB, a]))).rejects.toThrow(/já tem loja/);
    await como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaB]));
    expect((await q1("select loja_referencia_id from core.usuario where id = $1", [a])).loja_referencia_id).toBe(lojaB);
  });

  it("quem não atende o aluno não define a loja dele", async () => {
    const a = await novoAluno();
    const outro = await novoAluno();
    await expect(como(db, outro, () => db.query("select core.definir_loja_referencia($1, $2)", [lojaA, a]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("avaliação presencial abre o ciclo", () => {
  it("avaliação online não pontua nem muda a data da reavaliação", async () => {
    const a = await novoAluno();
    const presencial = await avaliacaoAssinada(a);
    expect(await saldo(a)).toBe(50);
    const antes = (await como(db, a, () => q1("select saude.proxima_reavaliacao() as d"))).d;
    await avaliacaoAssinada(a, "online");
    expect(await saldo(a)).toBe(50);
    const depois = (await como(db, a, () => q1("select saude.proxima_reavaliacao() as d"))).d;
    expect(depois).toEqual(antes);
    const ciclo = (await como(db, a, () => q1("select saude.ciclo_atual() as c"))).c;
    expect(ciclo.avaliacao.id).toBe(presencial);
    await avaliacaoAssinada(a);
    expect(await saldo(a)).toBe(150);
  });

  it("primeira avaliação online não vale como avaliação inicial", async () => {
    const a = await novoAluno();
    await avaliacaoAssinada(a, "online");
    expect(await saldo(a)).toBe(0);
    expect((await como(db, a, () => q1("select saude.ciclo_atual() as c"))).c).toBeNull();
  });
});

describe("metas do ciclo", () => {
  const meta = (alvo: number, prazo = amanha()) => ({ indicador: "cintura", rotulo: "Cintura", unidade: "cm", valor_inicial: 90, valor_alvo: alvo, prazo });

  it("o profissional define até 3 metas; o aluno lê no ciclo; não geram pontos", async () => {
    const a = await novoAluno();
    const av = await avaliacaoAssinada(a);
    const antes = await saldo(a);
    await como(db, prof, () => db.query("select saude.definir_metas($1, $2)", [av, JSON.stringify([meta(86), { ...meta(80), indicador: "massa", rotulo: "Peso", unidade: "kg", valor_inicial: 82 }])]));
    const ciclo = (await como(db, a, () => q1("select saude.ciclo_atual() as c"))).c;
    expect(ciclo.metas).toHaveLength(2);
    expect(ciclo.metas[0]).toMatchObject({ ordem: 1, indicador: "cintura", valor_alvo: 86 });
    expect(await saldo(a)).toBe(antes);
    const n = await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and chave = $2", [a, `metas:${av}`]);
    expect(n.n).toBe(1);
    // Substitui ao salvar de novo.
    await como(db, prof, () => db.query("select saude.definir_metas($1, $2)", [av, JSON.stringify([meta(85)])]));
    expect((await como(db, a, () => q1("select saude.ciclo_atual() as c"))).c.metas).toHaveLength(1);
  });

  it("recusa mais de 3 metas, prazo vencido e avaliação que não é a do ciclo", async () => {
    const a = await novoAluno();
    const velha = await avaliacaoAssinada(a);
    const atual = await avaliacaoAssinada(a);
    const definir = (av: string, metas: unknown[]) => como(db, prof, () => db.query("select saude.definir_metas($1, $2)", [av, JSON.stringify(metas)]));
    await expect(definir(atual, [meta(1), meta(2), meta(3), meta(4)])).rejects.toThrow(/até 3/);
    await expect(definir(atual, [meta(86, "2020-01-01")])).rejects.toThrow(/Prazo/);
    await expect(definir(velha, [meta(86)])).rejects.toThrow(/mais recente/);
  });

  it("só quem atende o aluno define e lê metas, e a leitura do profissional fica no log", async () => {
    const a = await novoAluno();
    const av = await avaliacaoAssinada(a);
    const estranho = await profissionalAtivo();
    await expect(como(db, estranho, () => db.query("select saude.definir_metas($1, '[]')", [av]))).rejects.toThrow(/não vinculado/);
    await expect(como(db, estranho, () => q1("select saude.ciclo_atual($1) as c", [a]))).rejects.toThrow(/não vinculado/);
    await expect(como(db, a, () => db.query("select * from saude.meta_ciclo"))).rejects.toThrow(/permission denied/);
    await como(db, prof, () => q1("select saude.ciclo_atual($1) as c", [a]));
    const log = await q1("select count(*)::int as n from saude.log_acesso_saude where titular_id = $1 and recurso = 'metas' and acao = 'ler'", [a]);
    expect(log.n).toBe(1);
  });
});

describe("treino ligado à avaliação", () => {
  it("o programa publicado guarda a avaliação mais recente", async () => {
    const a = await novoAluno();
    const av = await avaliacaoAssinada(a);
    const prog = await publicarPrograma(a);
    expect((await q1("select avaliacao_id from saude.programa_treino where id = $1", [prog])).avaliacao_id).toBe(av);
    const ciclo = (await como(db, a, () => q1("select saude.ciclo_atual() as c"))).c;
    expect(ciclo.programa).toMatchObject({ id: prog, da_avaliacao: true });
  });

  it("nova avaliação avisa o profissional e entra na lista de treinos para revisar", async () => {
    const a = await novoAluno();
    await avaliacaoAssinada(a);
    await publicarPrograma(a);
    const lista = async () => (await como(db, prof, () => db.query("select * from saude.treinos_para_revisar()"))).rows.filter((r) => r.aluno_id === a);
    expect(await lista()).toHaveLength(0);
    const nova = await avaliacaoAssinada(a);
    expect(await lista()).toHaveLength(1);
    const n = await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and chave = $2", [prof, `revisar_treino:${nova}`]);
    expect(n.n).toBe(1);
    // Novo programa publicado com a avaliação nova sai da lista.
    await publicarPrograma(a);
    expect(await lista()).toHaveLength(0);
  });
});

describe("lembrete da reavaliação", () => {
  it("avisa 15 dias antes, citando a loja de referência", async () => {
    const a = await novoAluno();
    await como(db, a, () => db.query("select core.definir_loja_referencia($1)", [lojaA]));
    const av = await avaliacaoAssinada(a);
    await db.query("set session_replication_role = replica");
    await db.query("update saude.avaliacao set assinada_em = now() - interval '80 days', intervalo_reavaliacao_dias = 90 where id = $1", [av]);
    await db.query("set session_replication_role = origin");
    await db.query("select engajamento.gerar_lembretes()");
    const r = await q1(
      "select corpo from engajamento.notificacao where usuario_id = $1 and chave like 'reavaliacao:%'",
      [a],
    );
    expect(r.corpo).toContain("Loja Viva A");
  });
});
