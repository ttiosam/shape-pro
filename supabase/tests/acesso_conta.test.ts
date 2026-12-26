import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoAdmin = <T>(fn: () => Promise<T>) => como(db, admin, fn);
const existe = async (id: string) =>
  (await q1("select (select count(*) from auth.users where id = $1)::int as login, (select count(*) from core.usuario where id = $1)::int as cadastro", [id]));
const excluir = (id: string) => comoAdmin(() => db.query("select core.excluir_conta_sem_movimento($1)", [id]));
const movimento = async (id: string) => (await comoAdmin(() => q1("select core.movimento_da_conta($1) as m", [id]))).m as string[];

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
});
afterAll(async () => {
  await db.end();
});

describe("excluir conta sem movimento", () => {
  it("apaga login e cadastro, libera o e-mail e registra sem dados pessoais", async () => {
    const id = await criarUsuario(db);
    await db.query("insert into engajamento.notificacao (usuario_id, tipo, titulo) values ($1, 'sistema', 'Boas-vindas')", [id]);
    await como(db, id, () => db.query("select core.aceitar_documento(id) from core.documento_legal where vigente limit 1"));
    expect(await movimento(id)).toEqual([]);
    await excluir(id);
    expect(await existe(id)).toEqual({ login: 0, cadastro: 0 });
    const log = await q1("select ator_id, detalhes from core.log_auditoria where acao = 'excluir_conta_sem_movimento' and alvo_id = $1", [id]);
    expect(log).toEqual({ ator_id: admin, detalhes: {} });
  });

  it("aluno só vinculado a um profissional ainda pode ser excluído; o profissional com aluno, não", async () => {
    const prof = await criarUsuario(db);
    await comoAdmin(() => db.query("select core.definir_tipo_conta($1, 'CREF', '870001-G', 'CE')", [prof]));
    const aluno = await criarUsuario(db);
    await comoAdmin(() => db.query("select core.vincular_aluno($1, $2)", [aluno, prof]));
    expect(await movimento(prof)).toEqual(["atendimento a alunos"]);
    await expect(excluir(prof)).rejects.toThrow(/atendimento a alunos/);
    await excluir(aluno);
    expect((await existe(aluno)).cadastro).toBe(0);
    await excluir(prof);
    expect((await existe(prof)).cadastro).toBe(0);
  });

  it("recusa conta com plano e não apaga nada", async () => {
    const id = await criarUsuario(db);
    await comoAdmin(() => db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [id]));
    expect(await movimento(id)).toEqual(["plano ou pagamento"]);
    await expect(excluir(id)).rejects.toThrow(/já tem movimento: plano ou pagamento/);
    expect(await existe(id)).toEqual({ login: 1, cadastro: 1 });
  });

  it("só admin, e nunca sobre conta de admin", async () => {
    const id = await criarUsuario(db);
    const outro = await criarUsuario(db);
    for (const f of ["excluir_conta_sem_movimento", "movimento_da_conta", "autorizar_link_senha"]) {
      await expect(como(db, outro, () => db.query(`select core.${f}($1)`, [id]))).rejects.toThrow(/administradores/);
      await expect(como(db, null, () => db.query(`select core.${f}($1)`, [id]))).rejects.toThrow();
    }
    await tornarAdmin(db, outro);
    await expect(excluir(outro)).rejects.toThrow(/administrador/);
    await expect(excluir(admin)).rejects.toThrow(/administrador/);
    await expect(comoAdmin(() => db.query("select core.autorizar_link_senha($1)", [outro]))).rejects.toThrow(/administrador/);
  });
});

it("gerar link de senha fica na auditoria", async () => {
  const id = await criarUsuario(db);
  await comoAdmin(() => db.query("select core.autorizar_link_senha($1)", [id]));
  const log = await q1("select ator_id from core.log_auditoria where acao = 'gerar_link_senha' and alvo_id = $1", [id]);
  expect(log.ator_id).toBe(admin);
});
