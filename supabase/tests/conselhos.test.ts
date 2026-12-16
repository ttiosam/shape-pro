import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let educador: string;
let medico: string;
let aluno: string;
let contador = 830000;

async function profissional(conselho: string, numero?: string): Promise<string> {
  const id = await criarUsuario(db, { nome: `${conselho} ${contador}` });
  contador += 1;
  const num = numero ?? (conselho === "CREF" ? `${contador}-G` : String(contador));
  await como(db, id, () =>
    db.query("insert into core.profissional (usuario_id, cref, cref_uf, conselho) values ($1, $2, 'CE', $3)", [id, num, conselho]),
  );
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

const valor = async <T>(uid: string, sql: string, params: unknown[] = []): Promise<T> =>
  como(db, uid, async () => (await db.query(sql, params)).rows[0]?.v as T);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissional("CREF");
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  for (const t of ["antropometria", "wells"]) {
    await como(db, rt, () => db.query("select saude.aprovar('teste', $1)", [t]));
  }
  educador = await profissional("CREF");
  medico = await profissional("CRM", "12345");
  aluno = await criarUsuario(db, { nome: "Aluno Conselhos", sexo: "masculino", data_nascimento: "1992-02-02" });
  await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, educador]));
});
afterAll(async () => {
  await db.end();
});

describe("cadastro com outros conselhos", () => {
  it("aceita CRM, CREFITO e CRN e recusa número em formato errado", async () => {
    for (const c of ["CREFITO", "CRN"]) {
      const id = await profissional(c);
      expect(await valor<string>(id, "select core.registro_profissional() as v")).toMatch(new RegExp(`^${c} \\d+/CE$`));
    }
    const outro = await criarUsuario(db);
    await expect(
      como(db, outro, () =>
        db.query("insert into core.profissional (usuario_id, cref, cref_uf, conselho) values ($1, 'abc', 'CE', 'CRM')", [outro]),
      ),
    ).rejects.toThrow();
  });

  it("ninguém se cadastra sozinho como liberado pelo administrador", async () => {
    const u = await criarUsuario(db);
    await expect(
      como(db, u, () =>
        db.query(
          "insert into core.profissional (usuario_id, conselho, liberado_motivo) values ($1, 'LIBERADO_ADMIN', 'quero')",
          [u],
        ),
      ),
    ).rejects.toThrow();
  });

  it("CREF continua no formato antigo e só ele é educador físico", async () => {
    expect(await valor<string>(educador, "select core.registro_profissional() as v")).toMatch(/^\d+-G\/CE$/);
    expect(await valor<boolean>(educador, "select core.eh_educador_fisico() as v")).toBe(true);
    expect(await valor<boolean>(medico, "select core.eh_educador_fisico() as v")).toBe(false);
  });
});

describe("médico como avaliador", () => {
  it("vincular um médico não tira o profissional de educação física do aluno", async () => {
    await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, medico]));
    const principal = await db.query(
      "select profissional_id from core.vinculo_aluno_profissional where aluno_id = $1 and fim is null",
      [aluno],
    );
    expect(principal.rows.map((r) => r.profissional_id)).toEqual([educador]);
    const doMedico = await como(db, medico, async () => (await db.query("select aluno_id from saude.meus_alunos()")).rows);
    expect(doMedico.map((r) => r.aluno_id)).toContain(aluno);
  });

  it("médico avalia e assina com o registro do conselho", async () => {
    const id = await valor<string>(medico, "select saude.criar_avaliacao($1) as v", [aluno]);
    await como(db, medico, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 25 }])]),
    );
    await como(db, medico, () => db.query("select saude.assinar_avaliacao($1)", [id]));
    const r = await db.query("select assinatura_cref from saude.avaliacao where id = $1", [id]);
    expect(r.rows[0].assinatura_cref).toMatch(/^CRM 12345\/CE$/);
    const ident = await valor<{ profissional_cref: string }>(aluno, "select saude.identificacao_avaliacao($1) as v", [id]);
    expect(ident.profissional_cref).toBe("CRM 12345/CE");
  });

  it("médico não prescreve treino", async () => {
    await expect(como(db, medico, () => db.query("select saude.criar_programa($1, 'Treino')", [aluno]))).rejects.toThrow(
      /CREF/,
    );
  });

  it("encerrar o vínculo de avaliador tira o acesso", async () => {
    await como(db, admin, () => db.query("select core.encerrar_vinculo_avaliador($1, $2)", [aluno, medico]));
    await expect(como(db, medico, () => db.query("select saude.criar_avaliacao($1)", [aluno]))).rejects.toThrow();
  });
});

describe("liberação manual pelo administrador", () => {
  it("só o administrador libera, e com motivo", async () => {
    const u = await criarUsuario(db);
    await expect(
      como(db, educador, () => db.query("select core.liberar_acesso_profissional($1, 'teste')", [u])),
    ).rejects.toThrow(/administradores/);
    await expect(como(db, admin, () => db.query("select core.liberar_acesso_profissional($1, '')", [u]))).rejects.toThrow(
      /motivo/,
    );
  });

  it("usuário liberado vira profissional ativo, avalia e não prescreve treino", async () => {
    const u = await criarUsuario(db, { nome: "Fisiologista Liberada" });
    await como(db, admin, () => db.query("select core.liberar_acesso_profissional($1, 'Fisiologista do exercício')", [u]));
    const papel = await db.query("select papel::text from core.usuario where id = $1", [u]);
    expect(papel.rows[0].papel).toBe("profissional");
    expect(await valor<boolean>(u, "select core.eh_profissional_ativo() as v")).toBe(true);
    expect(await valor<boolean>(u, "select core.eh_educador_fisico() as v")).toBe(false);
    expect(await valor<string>(u, "select core.registro_profissional() as v")).toBe("Acesso liberado pelo administrador");
    await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, u]));
    const id = await valor<string>(u, "select saude.criar_avaliacao($1) as v", [aluno]);
    expect(id).toBeTruthy();
    const log = await db.query(
      "select count(*)::int as n from core.log_auditoria where acao = 'liberar_acesso_profissional' and alvo_id = $1",
      [u],
    );
    expect(log.rows[0].n).toBe(1);
  });

  it("liberar quem já pediu cadastro com registro ativa esse cadastro", async () => {
    const u = await criarUsuario(db);
    await como(db, u, () =>
      db.query("insert into core.profissional (usuario_id, cref, cref_uf, conselho) values ($1, '777', 'SP', 'CRN')", [u]),
    );
    await como(db, admin, () => db.query("select core.liberar_acesso_profissional($1, 'Conferi o CRN')", [u]));
    const p = await db.query("select conselho, cref_status::text as s from core.profissional where usuario_id = $1", [u]);
    expect(p.rows[0]).toEqual({ conselho: "CRN", s: "ativo" });
  });
});
