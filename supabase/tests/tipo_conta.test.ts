import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;

const definir = (uid: string, tipo: string, registro?: string, uf?: string, motivo?: string) =>
  como(db, admin, () => db.query("select core.definir_tipo_conta($1, $2, $3, $4, $5)", [uid, tipo, registro ?? null, uf ?? null, motivo ?? null]));

const estado = async (uid: string) =>
  (
    await db.query(
      `select u.papel::text as papel, p.conselho, p.cref, p.cref_uf, p.cref_status::text as status
         from core.usuario u left join core.profissional p on p.usuario_id = u.id where u.id = $1`,
      [uid],
    )
  ).rows[0];

const ativo = async (uid: string) =>
  como(db, uid, async () => (await db.query("select core.eh_profissional_ativo() as v")).rows[0].v as boolean);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
});
afterAll(async () => {
  await db.end();
});

describe("tipo de conta definido pelo admin", () => {
  it("transforma um aluno em educador físico com CREF já ativo", async () => {
    const u = await criarUsuario(db);
    await definir(u, "CREF", "840001-g", "ce");
    expect(await estado(u)).toEqual({ papel: "profissional", conselho: "CREF", cref: "840001-G", cref_uf: "CE", status: "ativo" });
    expect(await ativo(u)).toBe(true);
  });

  it("transforma em médico, aprova cadastro pendente e troca de conselho", async () => {
    const u = await criarUsuario(db);
    await como(db, u, () =>
      db.query("insert into core.profissional (usuario_id, cref, cref_uf, conselho) values ($1, '840002-G', 'SP', 'CREF')", [u]),
    );
    await definir(u, "CRM", "84002", "SP");
    expect(await estado(u)).toMatchObject({ papel: "profissional", conselho: "CRM", cref: "84002", status: "ativo" });
  });

  it("libera sem registro com motivo e volta para aluno", async () => {
    const u = await criarUsuario(db);
    await expect(definir(u, "LIBERADO_ADMIN")).rejects.toThrow(/motivo/);
    await definir(u, "LIBERADO_ADMIN", undefined, undefined, "Fisiologista da loja");
    expect(await ativo(u)).toBe(true);
    await definir(u, "cliente");
    expect((await estado(u)).papel).toBe("cliente");
    expect(await ativo(u)).toBe(false);
  });

  it("recusa registro em formato errado, sem UF ou já usado por outra conta", async () => {
    const a = await criarUsuario(db);
    const b = await criarUsuario(db);
    await expect(definir(a, "CREF", "12345", "CE")).rejects.toThrow(/000000-G/);
    await expect(definir(a, "CRN", "abc", "CE")).rejects.toThrow(/números/);
    await expect(definir(a, "CRN", "84003", "")).rejects.toThrow(/UF/);
    await definir(a, "CRN", "84003", "CE");
    await expect(definir(b, "CRN", "84003", "CE")).rejects.toThrow(/outra conta/);
  });

  it("só admin, e o admin não tira o próprio acesso", async () => {
    const u = await criarUsuario(db);
    await expect(como(db, u, () => db.query("select core.definir_tipo_conta($1, 'admin')", [u]))).rejects.toThrow(/administradores/);
    await expect(definir(admin, "cliente")).rejects.toThrow(/próprio/);
    await expect(definir(u, "medico")).rejects.toThrow(/inválido/);
  });

  it("registra na auditoria", async () => {
    const u = await criarUsuario(db);
    await definir(u, "atendente");
    const log = await db.query(
      "select detalhes from core.log_auditoria where acao = 'definir_tipo_conta' and alvo_id = $1",
      [u],
    );
    expect(log.rows[0].detalhes).toEqual({ tipo: "atendente" });
  });
});
