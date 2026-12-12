import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let prof: string;
let outroProf: string;
let aluno: string;
let aluno2: string;
let outroAluno: string;
let ex: Record<string, string>;
let contador = 500000;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoProf = <T>(fn: () => Promise<T>) => como(db, prof, fn);

const estrutura = () => ({
  nome: "Hipertrofia A/B",
  objetivo: "Hipertrofia",
  treinos: [
    {
      nome: "A",
      dias_semana: [1, 4],
      exercicios: [
        { exercicio_id: ex["Supino reto com barra"], alternativo_id: ex["Supino máquina"], series: 4, repeticoes: "8-12", carga_kg: 40, descanso_s: 90 },
        { exercicio_id: ex["Puxada frontal"], metodo: "bi_set", grupo: 1, series: 3, repeticoes: "10", carga_kg: 45, descanso_s: 0 },
        { exercicio_id: ex["Remada baixa no cabo"], metodo: "bi_set", grupo: 1, series: 3, repeticoes: "10", carga_kg: 40, descanso_s: 90 },
      ],
    },
    { nome: "B", dias_semana: [2, 5], exercicios: [{ exercicio_id: ex["Agachamento livre"], series: 4, repeticoes: "6-8", carga_kg: 60 }] },
  ],
  aerobicos: [
    { nome: "Corrida leve", modalidade: "corrida", dias_semana: [3], blocos: [{ tipo: "continuo", distancia_km: 5, pace_min_km: 6.5, zona: 2 }] },
  ],
});

async function programaPublicado(alunoId = aluno): Promise<string> {
  return comoProf(async () => {
    const { id } = await q1("select saude.criar_programa($1, 'Programa') as id", [alunoId]);
    await db.query("select saude.salvar_programa($1, $2)", [id, JSON.stringify(estrutura())]);
    await db.query("select saude.publicar_programa($1)", [id]);
    return id as string;
  });
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluna Treino" });
  aluno2 = await criarUsuario(db, { nome: "Aluno Dois" });
  outroAluno = await criarUsuario(db, { nome: "Aluno de Outro" });
  await como(db, admin, async () => {
    await db.query("select core.vincular_aluno($1, $2)", [aluno, prof]);
    await db.query("select core.vincular_aluno($1, $2)", [aluno2, prof]);
    await db.query("select core.vincular_aluno($1, $2)", [outroAluno, outroProf]);
  });
  const r = await db.query("select nome, id from treino.exercicio");
  ex = Object.fromEntries(r.rows.map((l) => [l.nome, l.id]));
});
afterAll(async () => {
  await db.end();
});

describe("biblioteca de exercícios", () => {
  it("profissional vê os da SHAPE e cria os próprios; cliente não lê o catálogo", async () => {
    const n = await comoProf(async () => (await q1("select count(*)::int as n from treino.exercicio")).n);
    expect(n).toBeGreaterThan(30);
    const meu = await comoProf(async () =>
      (await q1("insert into treino.exercicio (nome, grupo, criado_por) values ('Remada no TRX', 'costas', $1) returning id", [prof])).id,
    );
    const visto = await como(db, outroProf, async () => (await db.query("select id from treino.exercicio where id = $1", [meu])).rows);
    expect(visto).toHaveLength(0);
    await expect(
      comoProf(() => db.query("insert into treino.exercicio (nome, grupo, criado_por) values ('X', 'costas', $1)", [outroProf])),
    ).rejects.toThrow(/row-level security/);
    const cliente = await como(db, aluno, async () => (await q1("select count(*)::int as n from treino.exercicio")).n);
    expect(cliente).toBe(0);
  });
});

describe("programa de treino", () => {
  it("rascunho, publicação com CREF e trava depois de publicado", async () => {
    const id = await programaPublicado();
    const p = await comoProf(async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    expect(p.status).toBe("publicado");
    expect(p.assinatura_cref).toMatch(/-G\/CE$/);
    expect(p.treinos.map((t: { nome: string }) => t.nome)).toEqual(["A", "B"]);
    expect(p.treinos[0].exercicios[1].metodo_nome).toBe("Bi-set");
    expect(p.treinos[0].exercicios[0].alternativo.nome).toBe("Supino máquina");
    expect(p.aerobicos[0].blocos[0].pace_min_km).toBe(6.5);
    await expect(comoProf(() => db.query("select saude.salvar_programa($1, $2)", [id, JSON.stringify(estrutura())]))).rejects.toThrow(
      /publicado/,
    );
  });

  it("publicar um novo arquiva o anterior; aluno não vê rascunho", async () => {
    const primeiro = await programaPublicado(aluno2);
    const copia = await comoProf(async () => (await q1("select saude.copiar_programa($1) as id", [primeiro])).id);
    let lista = await como(db, aluno2, async () => (await db.query("select id, status from saude.listar_programas()")).rows);
    expect(lista.map((l) => l.id)).not.toContain(copia);
    await comoProf(() => db.query("select saude.publicar_programa($1)", [copia]));
    lista = await como(db, aluno2, async () => (await db.query("select id, status from saude.listar_programas()")).rows);
    expect(lista.find((l) => l.id === copia)?.status).toBe("publicado");
    expect(lista.find((l) => l.id === primeiro)?.status).toBe("arquivado");
  });

  it("valida repetições, exercício e vínculo", async () => {
    const id = await comoProf(async () => (await q1("select saude.criar_programa($1, 'Teste') as id", [aluno])).id);
    const ruim = estrutura();
    ruim.treinos[0]!.exercicios[0]!.repeticoes = "muitas";
    await expect(comoProf(() => db.query("select saude.salvar_programa($1, $2)", [id, JSON.stringify(ruim)]))).rejects.toThrow(/check/);
    await expect(comoProf(() => db.query("select saude.publicar_programa($1)", [id]))).rejects.toThrow(/ao menos um/);
    await expect(como(db, outroProf, () => db.query("select saude.criar_programa($1, 'X')", [aluno]))).rejects.toThrow(/não vinculado/);
    await expect(como(db, outroProf, () => db.query("select saude.ler_programa($1)", [id]))).rejects.toThrow(/não vinculado/);
  });

  it("modelo leva a estrutura sem cargas e gera programa para outro aluno", async () => {
    const id = await programaPublicado();
    const modelo = await comoProf(async () => (await q1("select saude.salvar_como_modelo($1, 'Hipertrofia iniciante') as id", [id])).id);
    const m = await comoProf(async () => q1("select estrutura from treino.modelo_treino where id = $1", [modelo]));
    expect(m.estrutura.treinos[0].exercicios[0].carga_kg).toBeUndefined();
    const novo = await comoProf(async () => (await q1("select saude.criar_programa($1, 'Do modelo', $2) as id", [aluno2, modelo])).id);
    const p = await comoProf(async () => (await q1("select saude.ler_programa($1) as p", [novo])).p);
    expect(p.treinos[0].exercicios).toHaveLength(3);
    expect(p.status).toBe("rascunho");
  });
});

describe("execução pelo aluno", () => {
  it("registra séries, troca pelo alternativo, conclui e mostra última carga", async () => {
    const id = await programaPublicado();
    const p = await como(db, aluno, async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    const treinoA = p.treinos[0];
    const supino = treinoA.exercicios[0];
    const exec = randomUUID();
    await como(db, aluno, async () => {
      await db.query("select saude.iniciar_execucao($1, $2)", [exec, treinoA.id]);
      await db.query("select saude.iniciar_execucao($1, $2)", [exec, treinoA.id]); // reenvio não duplica
      await db.query("select saude.registrar_serie($1, $2, 1, 10, 42.5)", [exec, supino.id]);
      await db.query("select saude.registrar_serie($1, $2, 2, 9, 42.5, true)", [exec, supino.id]);
    });
    await expect(como(db, aluno, () => db.query("select saude.registrar_serie($1, $2, 1, 10, 50)", [exec, treinoA.exercicios[1].id])))
      .resolves.toBeDefined();
    await expect(
      como(db, aluno, () => db.query("select saude.registrar_serie($1, $2, 1, 10, 50, true)", [exec, treinoA.exercicios[1].id])),
    ).rejects.toThrow(/não tem alternativo/);
    await como(db, aluno, () => db.query("select saude.concluir_execucao($1)", [exec]));

    const hist = await como(db, aluno, async () => (await db.query("select * from saude.historico_execucoes()")).rows);
    expect(hist[0].series).toBe(3);
    expect(Number(hist[0].volume_kg)).toBeCloseTo(10 * 42.5 + 9 * 42.5 + 10 * 50);
    const depois = await como(db, aluno, async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    expect(Number(depois.treinos[0].exercicios[0].ultima_carga)).toBe(42.5);
    // O profissional vê o histórico; outro aluno não registra na execução.
    const visto = await comoProf(async () => (await db.query("select * from saude.historico_execucoes($1)", [aluno])).rows);
    expect(visto.length).toBeGreaterThan(0);
    await expect(
      como(db, aluno2, () => db.query("select saude.registrar_serie($1, $2, 3, 10, 40)", [exec, supino.id])),
    ).rejects.toThrow(/não encontrada/);
  });

  it("aluno não executa treino de outro nem de programa arquivado", async () => {
    const id = await programaPublicado(outroAluno === aluno ? aluno : aluno2);
    const p = await comoProf(async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    await expect(
      como(db, aluno, () => db.query("select saude.iniciar_execucao($1, $2)", [randomUUID(), p.treinos[0].id])),
    ).rejects.toThrow(/não encontrado/);
    await comoProf(() => db.query("select saude.arquivar_programa($1)", [id]));
    await expect(
      como(db, aluno2, () => db.query("select saude.iniciar_execucao($1, $2)", [randomUUID(), p.treinos[0].id])),
    ).rejects.toThrow(/não encontrado/);
  });
});
