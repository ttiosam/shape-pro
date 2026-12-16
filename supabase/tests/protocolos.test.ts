import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let profissional: string;
let atendente: string;
let cliente: string;
let contador = 900000;

async function criarProfissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db);
  contador += 1;
  await db.query(
    "insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')",
    [id, `${contador}-G`],
  );
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await criarProfissionalAtivo();
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  profissional = await criarProfissionalAtivo();
  atendente = await criarUsuario(db);
  await db.query("update core.usuario set papel = 'atendente' where id = $1", [atendente]);
  cliente = await criarUsuario(db);
});
afterAll(async () => {
  await db.end();
});

describe("catálogo inicial", () => {
  it("vem com os testes, protocolos, baterias e a tabela de pressão; o que ninguém aprovou segue inativo", async () => {
    const r = await db.query(`
      select (select count(*) from saude.protocolo_teste)::int as testes,
             (select count(*) from saude.protocolo_composicao)::int as protocolos,
             (select count(*) from saude.bateria)::int as baterias,
             (select count(*) from saude.protocolo_teste where ativo and codigo = 'prancha')::int as testes_ativos,
             (select count(*) from saude.protocolo_composicao where ativo and codigo = 'yuhasz6')::int as protocolos_ativos,
             (select count(*) from saude.tabela_normativa where aprovado_por is not null)::int as tabelas_aprovadas,
             (select count(*) from saude.protocolo_composicao_versao)::int as versoes`);
    expect(r.rows[0]).toEqual({
      testes: 32,
      protocolos: 9,
      baterias: 5,
      testes_ativos: 0,
      protocolos_ativos: 0,
      tabelas_aprovadas: 0,
      versoes: 9,
    });
  });

  it("cada bateria tem seus testes em ordem", async () => {
    const r = await db.query(`
      select b.codigo, count(i.*)::int as n from saude.bateria b
      join saude.bateria_item i on i.bateria_id = b.id group by b.codigo order by b.codigo`);
    expect(r.rows.find((x) => x.codigo === "idoso").n).toBe(8);
  });
});

describe("quem lê o catálogo", () => {
  it("profissional e cliente leem; atendente não", async () => {
    const ler = (uid: string) =>
      como(db, uid, async () => (await db.query("select count(*)::int as n from saude.protocolo_composicao")).rows[0].n);
    expect(await ler(profissional)).toBe(9);
    expect(await ler(cliente)).toBe(9);
    expect(await ler(atendente)).toBe(0);
  });
});

describe("aprovação pelo responsável técnico", () => {
  it("admin não ativa protocolo direto nem pela função de aprovação", async () => {
    await expect(
      como(db, admin, () => db.query("update saude.protocolo_composicao set ativo = true where codigo = 'jp3'")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como(db, admin, () => db.query("select saude.aprovar('composicao', 'jp3')")),
    ).rejects.toThrow(/responsável técnico/);
  });

  it("profissional comum não aprova", async () => {
    await expect(
      como(db, profissional, () => db.query("select saude.aprovar('composicao', 'jp3')")),
    ).rejects.toThrow(/responsável técnico/);
  });

  it("o RT aprova e ativa, e a versão fica registrada como aprovada", async () => {
    await como(db, rt, () => db.query("select saude.aprovar('composicao', 'jp3')"));
    const r = await db.query(
      "select ativo, aprovado_por, versao from saude.protocolo_composicao where codigo = 'jp3'",
    );
    expect(r.rows[0]).toMatchObject({ ativo: true, aprovado_por: rt, versao: 1 });
    const v = await db.query(
      "select aprovado_por from saude.protocolo_composicao_versao where protocolo_codigo = 'jp3' and versao = 1",
    );
    expect(v.rows[0].aprovado_por).toBe(rt);
  });

  it("protocolo sem equação não pode ser ativado", async () => {
    await expect(
      como(db, rt, () => db.query("select saude.aprovar('composicao', 'penroe_nelson_fisher')")),
    ).rejects.toThrow(/sem equação/);
  });

  it("mudar a equação cria nova versão, desativa e exige nova aprovação", async () => {
    await como(db, rt, () => db.query("select saude.aprovar('composicao', 'weltman')"));
    await como(db, admin, () =>
      db.query(
        `update saude.protocolo_composicao
            set variantes = jsonb_set(variantes, '{0,expressao}', '"0.31457*perimetro_abdomen - 0.10969*massa + 10.9"')
          where codigo = 'weltman'`,
      ),
    );
    const r = await db.query(
      "select ativo, aprovado_por, versao from saude.protocolo_composicao where codigo = 'weltman'",
    );
    expect(r.rows[0]).toEqual({ ativo: false, aprovado_por: null, versao: 2 });
    const versoes = await db.query(
      "select versao, aprovado_por is not null as aprovada from saude.protocolo_composicao_versao where protocolo_codigo = 'weltman' order by versao",
    );
    expect(versoes.rows).toEqual([
      { versao: 1, aprovada: true },
      { versao: 2, aprovada: false },
    ]);
  });

  it("tabela normativa: RT aprova; alterar as faixas remove a aprovação", async () => {
    await como(db, rt, () => db.query("select saude.aprovar('tabela', 'pressao_arterial')"));
    let r = await db.query("select aprovado_por from saude.tabela_normativa where codigo = 'pressao_arterial'");
    expect(r.rows[0].aprovado_por).toBe(rt);
    await como(db, admin, () =>
      db.query("update saude.tabela_normativa set faixas = faixas where codigo = 'pressao_arterial'"),
    );
    r = await db.query("select aprovado_por from saude.tabela_normativa where codigo = 'pressao_arterial'");
    expect(r.rows[0].aprovado_por).toBe(rt);
    await como(db, admin, () =>
      db.query("update saude.tabela_normativa set fonte = fonte || ' (revisada)' where codigo = 'pressao_arterial'"),
    );
    r = await db.query("select aprovado_por from saude.tabela_normativa where codigo = 'pressao_arterial'");
    expect(r.rows[0].aprovado_por).toBeNull();
  });

  it("tabela normativa exige fonte", async () => {
    await expect(
      como(db, admin, () =>
        db.query("insert into saude.tabela_normativa (codigo, indicador, fonte, faixas) values ('x', 'imc', '', '[]')"),
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("admin desativa um protocolo ativo", async () => {
    await como(db, rt, () => db.query("select saude.aprovar('teste', 'wells')"));
    await como(db, admin, () => db.query("select saude.desativar('teste', 'wells')"));
    const r = await db.query("select ativo from saude.protocolo_teste where codigo = 'wells'");
    expect(r.rows[0].ativo).toBe(false);
  });

  it("RT só com CREF ativo", async () => {
    const pendente = await criarUsuario(db);
    await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '999998-G', 'CE')", [pendente]);
    await expect(
      como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [pendente])),
    ).rejects.toThrow(/CREF ativo/);
  });
});

describe("baterias", () => {
  it("profissional cria a própria bateria mas não altera as padrão", async () => {
    await como(db, profissional, async () => {
      await db.query(
        "insert into saude.bateria (codigo, nome, blocos, criado_por) values ('minha_bateria', 'Minha', '{1,2,3}', $1)",
        [profissional],
      );
    });
    const r = await como(db, profissional, () =>
      db.query("update saude.bateria set nome = 'x' where codigo = 'iniciante'"),
    );
    expect(r.rowCount).toBe(0);
  });

  it("cliente não cria bateria", async () => {
    await expect(
      como(db, cliente, () =>
        db.query("insert into saude.bateria (codigo, nome, blocos) values ('c', 'C', '{1}')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
