import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import {
  aceitesObrigatorios,
  como,
  conectar,
  criarUsuario,
  documentosVigentes,
  tornarAdmin,
} from "./setup/db";

let db: pg.Client;

beforeAll(async () => {
  db = await conectar();
});
afterAll(async () => {
  await db.end();
});

function dataHaAnos(anos: number, diasExtras = 0): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - anos);
  d.setDate(d.getDate() + diasExtras);
  return d.toISOString().slice(0, 10);
}

describe("cadastro", () => {
  it("cria o perfil e registra os aceites com versão e horário", async () => {
    const docs = await documentosVigentes(db);
    const id = await criarUsuario(db, {
      nome: "Ana Exemplo",
      aceites: [...(await aceitesObrigatorios(db)), docs.marketing!],
    });
    const u = await db.query("select nome, papel::text from core.usuario where id = $1", [id]);
    expect(u.rows[0]).toEqual({ nome: "Ana Exemplo", papel: "cliente" });

    const c = await db.query(
      "select tipo::text, versao, registrado_em from core.consentimento where usuario_id = $1 order by tipo",
      [id],
    );
    expect(c.rows.map((l) => l.tipo).sort()).toEqual(
      ["consentimento_saude", "marketing", "politica_privacidade", "termos_uso"].sort(),
    );
    expect(c.rows.every((l) => l.versao === "0.1-minuta" && l.registrado_em instanceof Date)).toBe(
      true,
    );
  });

  it("bloqueia menores de 18 anos", async () => {
    await expect(
      criarUsuario(db, { data_nascimento: dataHaAnos(18, 1) }),
    ).rejects.toThrow(/maiores de 18/);
  });

  it("aceita quem faz 18 anos hoje", async () => {
    await expect(criarUsuario(db, { data_nascimento: dataHaAnos(18) })).resolves.toBeTypeOf(
      "string",
    );
  });

  it("exige o consentimento destacado de dados de saúde", async () => {
    const docs = await documentosVigentes(db);
    await expect(
      criarUsuario(db, { aceites: [docs.termos_uso!, docs.politica_privacidade!] }),
    ).rejects.toThrow(/consentimento_saude/);
  });

  it("exige data de nascimento", async () => {
    await expect(criarUsuario(db, { data_nascimento: "" })).rejects.toThrow();
  });
});

describe("isolamento entre usuários", () => {
  it("um cliente não vê o perfil nem os consentimentos de outro", async () => {
    const a = await criarUsuario(db);
    const b = await criarUsuario(db);
    const vistos = await como(db, a, async () => {
      const u = await db.query("select id from core.usuario");
      const c = await db.query("select distinct usuario_id from core.consentimento");
      return { u: u.rows.map((l) => l.id), c: c.rows.map((l) => l.usuario_id) };
    });
    expect(vistos.u).toEqual([a]);
    expect(vistos.c).toEqual([a]);
    expect(vistos.u).not.toContain(b);
  });

  it("um cliente não consegue se promover a admin", async () => {
    const a = await criarUsuario(db);
    await expect(
      como(db, a, () => db.query("update core.usuario set papel = 'admin' where id = $1", [a])),
    ).rejects.toThrow(/permission denied/);
  });

  it("um cliente edita o próprio nome", async () => {
    const a = await criarUsuario(db);
    await como(db, a, () =>
      db.query("update core.usuario set nome = 'Nome Novo' where id = $1", [a]),
    );
    const r = await db.query("select nome from core.usuario where id = $1", [a]);
    expect(r.rows[0].nome).toBe("Nome Novo");
  });
});

describe("consentimentos", () => {
  it("são imutáveis para o titular", async () => {
    const a = await criarUsuario(db);
    await expect(
      como(db, a, () =>
        db.query("update core.consentimento set versao = 'x' where usuario_id = $1", [a]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como(db, a, () => db.query("delete from core.consentimento where usuario_id = $1", [a])),
    ).rejects.toThrow(/permission denied/);
  });

  it("o titular revoga o consentimento de saúde e o registro original é mantido", async () => {
    const a = await criarUsuario(db);
    const qtd = await como(db, a, async () => {
      const r = await db.query("select core.revogar_consentimento('consentimento_saude') as n");
      return r.rows[0].n;
    });
    expect(qtd).toBe(1);
    const tem = await como(db, a, async () => {
      const r = await db.query("select core.tem_consentimento('consentimento_saude') as t");
      return r.rows[0].t;
    });
    expect(tem).toBe(false);
    const r = await db.query(
      "select revogado_em from core.consentimento where usuario_id = $1 and tipo = 'consentimento_saude'",
      [a],
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].revogado_em).toBeInstanceOf(Date);
  });

  it("termos de uso não são revogáveis", async () => {
    const a = await criarUsuario(db);
    await expect(
      como(db, a, () => db.query("select core.revogar_consentimento('termos_uso')")),
    ).rejects.toThrow(/não é revogável/);
  });

  it("opt-in de marketing posterior fica registrado", async () => {
    const a = await criarUsuario(db);
    const docs = await documentosVigentes(db);
    await como(db, a, () => db.query("select core.aceitar_documento($1)", [docs.marketing]));
    const tem = await como(db, a, async () => {
      const r = await db.query("select core.tem_consentimento('marketing') as t");
      return r.rows[0].t;
    });
    expect(tem).toBe(true);
  });
});

describe("planos e assinaturas", () => {
  it("visitante não logado vê os planos ativos", async () => {
    const planos = await como(db, null, async () => {
      const r = await db.query("select codigo from core.plano order by ordem");
      return r.rows.map((l) => l.codigo);
    });
    expect(planos).toEqual(["avulsa", "evolucao", "performance"]);
  });

  it("cliente não altera preço de plano", async () => {
    const a = await criarUsuario(db);
    const r = await como(db, a, () =>
      db.query("update core.plano set preco_mensal_centavos = 1 where codigo = 'evolucao'"),
    );
    expect(r.rowCount).toBe(0);
  });

  it("cliente não cria assinatura para si mesmo", async () => {
    const a = await criarUsuario(db);
    await expect(
      como(db, a, () =>
        db.query(
          `insert into core.assinatura (usuario_id, plano_id, periodicidade, status, origem, ativado_por)
           select $1, id, 'mensal', 'ativa', 'manual', $1 from core.plano where codigo = 'performance'`,
          [a],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("cliente não usa a ativação manual", async () => {
    const a = await criarUsuario(db);
    await expect(
      como(db, a, () =>
        db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [a]),
      ),
    ).rejects.toThrow(/Apenas administradores/);
  });

  it("admin ativa manualmente, o cliente vê o plano e a ação fica auditada", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const cliente = await criarUsuario(db);

    const assinatura = await como(db, admin, async () => {
      const r = await db.query(
        "select core.ativar_assinatura_manual($1, 'evolucao', 'anual', null, 'Venda na loja') as id",
        [cliente],
      );
      return r.rows[0].id as string;
    });

    const plano = await como(db, cliente, async () => {
      const r = await db.query("select * from core.plano_ativo()");
      return r.rows[0];
    });
    expect(plano.plano_codigo).toBe("evolucao");
    expect(Number(plano.desconto_membro_pct)).toBe(5);

    const dias = await db.query(
      "select extract(day from fim - inicio)::int as d from core.assinatura where id = $1",
      [assinatura],
    );
    expect(dias.rows[0].d).toBe(365);

    const log = await db.query(
      "select acao, ator_id from core.log_auditoria where alvo_id = $1",
      [assinatura],
    );
    expect(log.rows).toEqual([{ acao: "ativar_assinatura_manual", ator_id: admin }]);
  });

  it("uma nova ativação substitui a anterior (uma ativa por vez)", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const cliente = await criarUsuario(db);
    await como(db, admin, async () => {
      await db.query("select core.ativar_assinatura_manual($1, 'avulsa', 'avulsa')", [cliente]);
      await db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [
        cliente,
      ]);
    });
    const r = await db.query(
      "select status::text, count(*)::int as n from core.assinatura where usuario_id = $1 group by status order by status",
      [cliente],
    );
    expect(r.rows).toEqual([
      { status: "ativa", n: 1 },
      { status: "cancelada", n: 1 },
    ]);
  });

  it("avaliação avulsa dá 30 dias de acesso", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const cliente = await criarUsuario(db);
    const id = await como(db, admin, async () => {
      const r = await db.query(
        "select core.ativar_assinatura_manual($1, 'avulsa', 'avulsa') as id",
        [cliente],
      );
      return r.rows[0].id;
    });
    const r = await db.query(
      "select extract(day from fim - inicio)::int as d from core.assinatura where id = $1",
      [id],
    );
    expect(r.rows[0].d).toBe(30);
  });

  it("um cliente não vê a assinatura de outro", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const a = await criarUsuario(db);
    const b = await criarUsuario(db);
    await como(db, admin, () =>
      db.query("select core.ativar_assinatura_manual($1, 'evolucao', 'mensal')", [b]),
    );
    const vistas = await como(db, a, async () => {
      const r = await db.query("select * from core.assinatura");
      const p = await db.query("select * from core.plano_ativo($1)", [b]);
      return { assinaturas: r.rowCount, plano: p.rowCount };
    });
    expect(vistas).toEqual({ assinaturas: 0, plano: 0 });
  });
});

describe("profissionais e CREF", () => {
  it("o próprio usuário solicita cadastro com CREF, que nasce pendente", async () => {
    const p = await criarUsuario(db);
    await como(db, p, () =>
      db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '123456-G', 'CE')", [
        p,
      ]),
    );
    const r = await db.query("select cref_status::text from core.profissional where usuario_id = $1", [p]);
    expect(r.rows[0].cref_status).toBe("pendente");
    const ativo = await como(db, p, async () => {
      const x = await db.query("select core.eh_profissional_ativo() as a");
      return x.rows[0].a;
    });
    expect(ativo).toBe(false);
  });

  it("rejeita CREF em formato inválido", async () => {
    const p = await criarUsuario(db);
    await expect(
      como(db, p, () =>
        db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, 'abc', 'CE')", [p]),
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("o profissional não ativa o próprio CREF", async () => {
    const p = await criarUsuario(db);
    await como(db, p, () =>
      db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '223456-G', 'CE')", [
        p,
      ]),
    );
    await expect(
      como(db, p, () =>
        db.query("update core.profissional set cref_status = 'ativo' where usuario_id = $1", [p]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como(db, p, () => db.query("select core.definir_status_cref($1, 'ativo')", [p])),
    ).rejects.toThrow(/Apenas administradores/);
  });

  it("admin ativa o CREF, o usuário vira profissional e passa a ver só os próprios alunos", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const p = await criarUsuario(db, { nome: "Prof Exemplo" });
    const aluno = await criarUsuario(db, { nome: "Aluno Exemplo" });
    const outro = await criarUsuario(db, { nome: "Outro Aluno" });
    await db.query(
      "insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '323456-G', 'CE')",
      [p],
    );
    await como(db, admin, async () => {
      await db.query("select core.definir_status_cref($1, 'ativo')", [p]);
      await db.query("select core.vincular_aluno($1, $2)", [aluno, p]);
    });
    const vistos = await como(db, p, async () => {
      const r = await db.query("select nome from core.usuario where id <> $1 order by nome", [p]);
      const a = await db.query("select core.eh_profissional_ativo() as a");
      return { nomes: r.rows.map((l) => l.nome), ativo: a.rows[0].a };
    });
    expect(vistos.ativo).toBe(true);
    expect(vistos.nomes).toEqual(["Aluno Exemplo"]);
    expect(vistos.nomes).not.toContain("Outro Aluno");
    void outro;
  });

  it("não vincula aluno a profissional sem CREF ativo", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const p = await criarUsuario(db);
    const aluno = await criarUsuario(db);
    await db.query(
      "insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '423456-G', 'CE')",
      [p],
    );
    await expect(
      como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, p])),
    ).rejects.toThrow(/registro ativo/);
  });

  it("respeita o limite de alunos por profissional", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    const p = await criarUsuario(db);
    await db.query(
      "insert into core.profissional (usuario_id, cref, cref_uf, limite_alunos) values ($1, '523456-G', 'CE', 1)",
      [p],
    );
    const a1 = await criarUsuario(db);
    const a2 = await criarUsuario(db);
    await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [p]));
    await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [a1, p]));
    await expect(
      como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [a2, p])),
    ).rejects.toThrow(/Limite de 1 alunos/);
  });
});

describe("auditoria", () => {
  it("só admin lê o log de auditoria", async () => {
    const a = await criarUsuario(db);
    const n = await como(db, a, async () => (await db.query("select * from core.log_auditoria")).rowCount);
    expect(n).toBe(0);
  });

  it("ninguém escreve diretamente no log", async () => {
    const admin = await criarUsuario(db);
    await tornarAdmin(db, admin);
    await expect(
      como(db, admin, () =>
        db.query("insert into core.log_auditoria (acao, alvo_tipo) values ('x', 'y')"),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
