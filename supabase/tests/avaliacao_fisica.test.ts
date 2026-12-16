import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let outroProf: string;
let aluno: string;
let contador = 810000;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

const novaAvaliacao = () =>
  como(db, prof, async () => (await db.query("select saude.criar_avaliacao($1) as id", [aluno])).rows[0].id as string);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  await como(db, rt, () => db.query("select saude.aprovar('teste', 'antropometria')"));
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluna Etapas", sexo: "feminino", data_nascimento: "1990-06-20" });
  await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, prof]));
});
afterAll(async () => {
  await db.end();
});

describe("dados básicos da avaliação física", () => {
  it("guarda data e hora da avaliação e recalcula a idade naquela data", async () => {
    const id = await novaAvaliacao();
    const r = await como(db, prof, async () =>
      (await db.query("select saude.atualizar_dados_basicos($1, '2025-06-19 10:00-03', null) as r", [id])).rows[0].r,
    );
    expect(r.idade).toBe(34); // faz 35 em 20/06/2025
    const a = await como(db, prof, async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(new Date(a.realizada_em).toISOString()).toBe("2025-06-19T13:00:00.000Z");
    expect(a.idade).toBe(34);
  });

  it("permite ajustar o sexo usado pelas equações", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () => db.query("select saude.atualizar_dados_basicos($1, now(), 'masculino')", [id]));
    const a = await como(db, prof, async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(a.sexo).toBe("masculino");
  });

  it("recusa data no futuro e acesso de outro profissional", async () => {
    const id = await novaAvaliacao();
    await expect(
      como(db, prof, () => db.query("select saude.atualizar_dados_basicos($1, now() + interval '2 days')", [id])),
    ).rejects.toThrow(/futuro/);
    await expect(como(db, outroProf, () => db.query("select saude.atualizar_dados_basicos($1, now())", [id]))).rejects.toThrow();
  });

  it("identificação traz nascimento e profissional; o aluno não vê rascunho", async () => {
    const id = await novaAvaliacao();
    const r = await como(db, prof, async () => (await db.query("select saude.identificacao_avaliacao($1) as r", [id])).rows[0].r);
    expect(r).toMatchObject({ aluno_nome: "Aluna Etapas", data_nascimento: "1990-06-20" });
    expect(r.profissional_cref).toMatch(/^\d+-G\/CE$/);
    await expect(como(db, aluno, () => db.query("select saude.identificacao_avaliacao($1)", [id]))).rejects.toThrow(/não assinada/);
  });

  it("listar_avaliacoes devolve a data em que foi realizada, mais recente primeiro", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () => db.query("select saude.atualizar_dados_basicos($1, '2024-01-10 09:00-03')", [id]));
    const lista = await como(db, prof, async () => (await db.query("select * from saude.listar_avaliacoes($1)", [aluno])).rows);
    expect(lista[lista.length - 1].id).toBe(id);
    expect(lista.every((l: { realizada_em: Date }) => l.realizada_em instanceof Date)).toBe(true);
  });
});

describe("avaliações em andamento", () => {
  it("lista só os rascunhos do próprio profissional", async () => {
    const id = await novaAvaliacao();
    const meus = await como(db, prof, async () => (await db.query("select * from saude.avaliacoes_em_andamento()")).rows);
    expect(meus.map((r: { id: string }) => r.id)).toContain(id);
    const outros = await como(db, outroProf, async () => (await db.query("select * from saude.avaliacoes_em_andamento()")).rows);
    expect(outros).toHaveLength(0);
  });
});

describe("equações conferidas", () => {
  it("Petroski e Yuhasz entram na versão 2 e continuam inativos até o RT aprovar", async () => {
    const r = await db.query(
      "select codigo, versao, ativo, variantes from saude.protocolo_composicao where codigo in ('petroski4', 'yuhasz6') order by codigo",
    );
    expect(r.rows.map((x) => [x.codigo, x.versao, x.ativo])).toEqual([
      ["petroski4", 2, false],
      ["yuhasz6", 2, false],
    ]);
    const fem = r.rows[0].variantes.find((v: { sexo: string }) => v.sexo === "feminino");
    expect(fem.dobrasSomadas).toEqual(["subescapular", "triceps", "suprailiaca", "panturrilha_medial"]);
    expect(r.rows[1].variantes[0].dobrasSomadas).toContain("supraespinhal");
  });
});
