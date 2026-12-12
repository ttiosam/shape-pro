import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let prof: string;
let outroProf: string;
let aluno: string;
let alunoPerf: string;
let nutri: string;
let treinoA: string;
let exercicios: string[];
let contador = 400000;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoProf = <T>(fn: () => Promise<T>) => como(db, prof, fn);

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

async function publicarPrograma(alunoId: string): Promise<{ treino: string; exercicios: string[] }> {
  const ex = (await db.query("select id from treino.exercicio order by nome limit 2")).rows.map((r) => r.id as string);
  return comoProf(async () => {
    const { id } = await q1("select saude.criar_programa($1, 'Programa') as id", [alunoId]);
    await db.query("select saude.salvar_programa($1, $2)", [
      id,
      JSON.stringify({
        nome: "Programa",
        treinos: [{ nome: "A", dias_semana: [1], exercicios: ex.map((e) => ({ exercicio_id: e, series: 2, repeticoes: "10", carga_kg: 20, descanso_s: 60 })) }],
        aerobicos: [],
      }),
    ]);
    await db.query("select saude.publicar_programa($1)", [id]);
    const p = await q1("select saude.ler_programa($1) as p", [id]);
    return { treino: p.p.treinos[0].id, exercicios: p.p.treinos[0].exercicios.map((e: { id: string }) => e.id) };
  });
}

async function treinar(alunoId: string, quando = "now()"): Promise<string> {
  const id = randomUUID();
  await como(db, alunoId, async () => {
    await db.query("select saude.iniciar_execucao($1, $2)", [id, treinoA]);
    await db.query("select saude.registrar_serie($1, $2, 1, 10, 20)", [id, exercicios[0]]);
    await db.query("select saude.concluir_execucao($1)", [id]);
  });
  if (quando !== "now()") {
    await db.query(`update saude.execucao_treino set iniciada_em = ${quando}, concluida_em = ${quando} where id = $1`, [id]);
  }
  return id;
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluna Acompanhada" });
  alunoPerf = await criarUsuario(db, { nome: "Aluno Performance" });
  nutri = await criarUsuario(db, { nome: "Nutri Parceira" });
  await como(db, admin, async () => {
    await db.query("select core.vincular_aluno($1, $2)", [aluno, prof]);
    await db.query("select core.vincular_aluno($1, $2)", [alunoPerf, prof]);
    await db.query("select core.definir_papel($1, 'nutricionista')", [nutri]);
    await db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [alunoPerf]);
    await db.query("select core.ativar_assinatura_manual($1, 'evolucao', 'mensal')", [aluno]);
  });
  ({ treino: treinoA, exercicios } = await publicarPrograma(aluno));
});
afterAll(async () => {
  await db.end();
});

describe("feedback do treino", () => {
  it("aluno registra Borg e dor; profissional recebe aviso e lê o relatório, que marca como lido", async () => {
    const exec = await treinar(aluno);
    await como(db, aluno, () =>
      db.query("select saude.registrar_feedback($1, 7, 'Joelho direito', 4, $2, 'Cansada')", [exec, [exercicios[1]]]),
    );
    const pend = await comoProf(async () => (await db.query("select * from saude.feedbacks_nao_lidos()")).rows);
    expect(pend.find((f) => f.execucao_id === exec)).toMatchObject({ borg: 7, com_dor: true, nao_fez: 1 });
    const aviso = await q1("select titulo, link from engajamento.notificacao where usuario_id = $1 and tipo = 'feedback'", [prof]);
    expect(aviso.titulo).toBe("Feedback de treino de Aluna");
    expect(aviso.titulo).not.toMatch(/joelho|dor/i);

    const r = await comoProf(async () => (await q1("select saude.relatorio_execucao($1) as r", [exec])).r);
    expect(r.feedback.borg).toBe(7);
    expect(r.exercicios[0].series).toHaveLength(1);
    const depois = await comoProf(async () => (await db.query("select * from saude.feedbacks_nao_lidos()")).rows);
    expect(depois.find((f) => f.execucao_id === exec)).toBeUndefined();
  });

  it("rejeita dor sem local, exercício de outro treino e feedback de outra pessoa", async () => {
    const exec = await treinar(aluno);
    await expect(como(db, aluno, () => db.query("select saude.registrar_feedback($1, 5, null, 6)", [exec]))).rejects.toThrow(/local/);
    await expect(
      como(db, aluno, () => db.query("select saude.registrar_feedback($1, 5, null, null, $2)", [exec, [randomUUID()]])),
    ).rejects.toThrow(/não faz parte/);
    await expect(como(db, alunoPerf, () => db.query("select saude.registrar_feedback($1, 5)", [exec]))).rejects.toThrow(/não encontrada/);
    await expect(como(db, outroProf, () => db.query("select saude.relatorio_execucao($1)", [exec]))).rejects.toThrow();
  });
});

describe("retenção", () => {
  it("classifica pelos critérios configurados", async () => {
    const cls = async (dias: number, treinos: number, dores: number, anterior: string | null = null, desde = "now()") =>
      (
        await q1(
          `select (engajamento.classificar_retencao($1, $2, $3, $4, ${desde}, c)).* from engajamento.config_retencao c`,
          [dias, treinos, dores, anterior],
        )
      ).status;
    expect(await cls(1, 6, 0)).toBe("engajado");
    expect(await cls(2, 2, 0)).toBe("oscilando");
    expect(await cls(10, 0, 0)).toBe("em_risco");
    expect(await cls(1, 6, 2)).toBe("em_risco");
    expect(await cls(21, 0, 0)).toBe("abandono");
    expect(await cls(1, 6, 0, "em_risco")).toBe("recuperado");
    expect(await cls(1, 6, 0, "recuperado", "now() - interval '3 days'")).toBe("recuperado");
    expect(await cls(1, 6, 0, "recuperado", "now() - interval '20 days'")).toBe("engajado");
  });

  it("aluno parado entra em risco, avisa o profissional uma vez e volta como recuperado ao treinar", async () => {
    await db.query("update core.vinculo_aluno_profissional set inicio = now() - interval '60 days' where aluno_id = $1", [alunoPerf]);
    const painel = await comoProf(async () => (await db.query("select * from engajamento.painel_retencao('abandono')")).rows);
    expect(painel.map((p) => p.aluno_id)).toContain(alunoPerf);

    await db.query("update core.vinculo_aluno_profissional set inicio = now() - interval '12 days' where aluno_id = $1", [alunoPerf]);
    await db.query("delete from engajamento.status_retencao where aluno_id = $1", [alunoPerf]);
    await db.query("select engajamento.atualizar_retencao()");
    await db.query("select engajamento.atualizar_retencao()");
    const avisos = await db.query(
      "select * from engajamento.notificacao where usuario_id = $1 and tipo = 'retencao' and titulo like 'Aluno Performance%'",
      [prof],
    );
    expect(avisos.rowCount).toBe(1);

    const { treino } = await publicarPrograma(alunoPerf);
    const exec = randomUUID();
    const te = (await q1("select id from saude.treino_exercicio where treino_id = $1 limit 1", [treino])).id;
    await como(db, alunoPerf, async () => {
      await db.query("select saude.iniciar_execucao($1, $2)", [exec, treino]);
      await db.query("select saude.registrar_serie($1, $2, 1, 10, 20)", [exec, te]);
      await db.query("select saude.concluir_execucao($1)", [exec]);
    });
    const s = await q1("select status from engajamento.status_retencao where aluno_id = $1", [alunoPerf]);
    expect(s.status).toBe("recuperado");
  });

  it("aluno e outro profissional não veem o status; só o admin altera os critérios", async () => {
    await expect(como(db, aluno, () => db.query("select * from engajamento.painel_retencao()"))).rejects.toThrow(/CREF/);
    const n = await como(db, aluno, async () => (await db.query("select * from engajamento.status_retencao")).rowCount);
    expect(n).toBe(0);
    const r = await como(db, prof, () => db.query("update engajamento.config_retencao set dias_risco = 5"));
    expect(r.rowCount).toBe(0);
    await como(db, admin, () => db.query("update engajamento.config_retencao set dias_risco = 10"));
  });
});

describe("agenda", () => {
  it("profissional agenda para o próprio aluno, aluno é avisado e lembretes não se repetem", async () => {
    const inicio = "now() + interval '5 hours'";
    const id = await comoProf(async () => (await q1(`select engajamento.criar_evento('atendimento', $1, ${inicio}, null, null, 'Loja Centro') as id`, [aluno])).id);
    await expect(
      como(db, outroProf, () => db.query("select engajamento.criar_evento('avaliacao', $1, now() + interval '1 day')", [aluno])),
    ).rejects.toThrow(/não vinculado/);

    const daAluna = await como(db, aluno, async () => (await db.query("select * from engajamento.agenda(now(), now() + interval '2 days')")).rows);
    expect(daAluna.find((e) => e.id === id)).toMatchObject({ tipo: "atendimento", local: "Loja Centro" });
    const aviso = await q1("select titulo from engajamento.notificacao where usuario_id = $1 and tipo = 'agenda'", [aluno]);
    expect(aviso.titulo).toMatch(/^Novo agendamento: Atendimento em/);

    await db.query("select engajamento.gerar_lembretes()");
    await db.query("select engajamento.gerar_lembretes()");
    const lembretes = await db.query("select usuario_id from engajamento.notificacao where tipo = 'lembrete' and chave like $1", [`lembrete:${id}:%`]);
    expect(lembretes.rows.map((l) => l.usuario_id).sort()).toEqual([aluno, prof].sort());

    await comoProf(() => db.query("select engajamento.alterar_evento($1, 'cancelado')", [id]));
    const cancel = await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and titulo like 'Cancelado:%'", [aluno]);
    expect(cancel.n).toBe(1);
  });

  it("teleconsulta: só aluno com plano que inclui; profissional não vê", async () => {
    await expect(
      como(db, aluno, () => db.query("select engajamento.criar_evento('teleconsulta', $1, now() + interval '3 days', null, null, null, 'https://clinica.exemplo/sala')", [aluno])),
    ).rejects.toThrow(/plano/);
    const id = await como(db, alunoPerf, async () =>
      (await q1("select engajamento.criar_evento('teleconsulta', $1, now() + interval '3 days', null, null, null, 'https://clinica.exemplo/sala') as id", [alunoPerf])).id,
    );
    await expect(
      como(db, alunoPerf, () => db.query("select engajamento.criar_evento('teleconsulta', $1, now() + interval '3 days', null, null, null, 'http://inseguro')", [alunoPerf])),
    ).rejects.toThrow();
    const doProf = await comoProf(async () => (await db.query("select * from engajamento.agenda(now(), now() + interval '10 days')")).rows);
    expect(doProf.find((e) => e.id === id)).toBeUndefined();
  });
});

describe("chat", () => {
  it("só com plano que inclui chat; mensagens e avisos para o outro lado", async () => {
    const semPlano = await como(db, aluno, async () => await q1("select * from engajamento.abrir_conversa()"));
    expect(semPlano.liberado).toBe(false);
    await expect(como(db, aluno, () => db.query("select engajamento.enviar_mensagem($1, 'Oi')", [semPlano.conversa_id]))).rejects.toThrow(/Performance/);

    const c = await como(db, alunoPerf, async () => await q1("select * from engajamento.abrir_conversa()"));
    expect(c).toMatchObject({ liberado: true });
    await como(db, alunoPerf, async () => {
      await db.query("select engajamento.enviar_mensagem($1, 'Posso trocar o supino?')", [c.conversa_id]);
      await db.query("select engajamento.enviar_mensagem($1, 'O aparelho está ocupado')", [c.conversa_id]);
    });
    const avisos = await db.query("select * from engajamento.notificacao where usuario_id = $1 and tipo = 'chat' and lida_em is null", [prof]);
    expect(avisos.rowCount).toBe(1);
    const lista = await comoProf(async () => (await db.query("select * from engajamento.minhas_conversas()")).rows);
    expect(lista.find((l) => l.aluno_id === alunoPerf)).toMatchObject({ nao_lidas: 2, liberado: true });

    const doProf = await comoProf(async () => await q1("select * from engajamento.abrir_conversa($1)", [alunoPerf]));
    expect(doProf.conversa_id).toBe(c.conversa_id);
    const msgs = await comoProf(async () => (await db.query("select * from engajamento.ler_mensagens($1)", [c.conversa_id])).rows);
    expect(msgs.map((m) => m.minha)).toEqual([false, false]);
    const depois = await db.query("select * from engajamento.notificacao where usuario_id = $1 and tipo = 'chat' and lida_em is null", [prof]);
    expect(depois.rowCount).toBe(0);

    await expect(como(db, outroProf, () => db.query("select * from engajamento.ler_mensagens($1)", [c.conversa_id]))).rejects.toThrow();
    const direto = await como(db, outroProf, async () => (await db.query("select * from engajamento.mensagem")).rowCount);
    expect(direto).toBe(0);
  });
});

describe("nutricionista", () => {
  it("convite do profissional fica pendente até o aluno aceitar; leitura só de assinados; revogação corta", async () => {
    const conv = await comoProf(async () => (await q1("select saude.convidar_nutricionista($1, $2) as id", [aluno, nutri])).id);
    await expect(como(db, nutri, () => db.query("select * from saude.listar_programas($1)", [aluno]))).rejects.toThrow(/Sem acesso/);
    expect(await como(db, nutri, async () => (await db.query("select * from saude.meus_pacientes()")).rowCount)).toBe(0);

    await como(db, aluno, () => db.query("select saude.responder_convite_nutricionista($1, true)", [conv]));
    const pac = await como(db, nutri, async () => (await db.query("select * from saude.meus_pacientes()")).rows);
    expect(pac.map((p) => p.aluno_id)).toEqual([aluno]);
    const progs = await como(db, nutri, async () => (await db.query("select * from saude.listar_programas($1)", [aluno])).rows);
    expect(progs.every((p) => p.status !== "rascunho")).toBe(true);
    expect(progs.length).toBeGreaterThan(0);

    // Rascunho do profissional não aparece para o nutricionista.
    const rasc = await comoProf(async () => (await q1("select saude.criar_programa($1, 'Rascunho') as id", [aluno])).id);
    await expect(como(db, nutri, () => db.query("select saude.ler_programa($1)", [rasc]))).rejects.toThrow(/não encontrado/);
    // Nutricionista só lê: não escreve.
    await expect(como(db, nutri, () => db.query("select saude.criar_programa($1, 'X')", [aluno]))).rejects.toThrow();

    const log = await q1("select count(*)::int as n from saude.log_acesso_saude where ator_id = $1 and titular_id = $2", [nutri, aluno]);
    expect(log.n).toBeGreaterThan(0);

    await como(db, aluno, () => db.query("select saude.revogar_nutricionista($1)", [conv]));
    await expect(como(db, nutri, () => db.query("select * from saude.listar_programas($1)", [aluno]))).rejects.toThrow(/Sem acesso/);
  });

  it("aluno concede direto; não dá para conceder a quem não é nutricionista nem duplicar", async () => {
    const id = await como(db, alunoPerf, async () => (await q1("select saude.convidar_nutricionista($1, $2) as id", [alunoPerf, nutri])).id);
    const a = await como(db, alunoPerf, async () => (await db.query("select * from saude.acessos_nutricionista()")).rows);
    expect(a.find((x) => x.id === id)).toMatchObject({ status: "ativo" });
    await expect(como(db, alunoPerf, () => db.query("select saude.convidar_nutricionista($1, $2)", [alunoPerf, nutri]))).rejects.toThrow(/já tem/);
    await expect(como(db, alunoPerf, () => db.query("select saude.convidar_nutricionista($1, $2)", [alunoPerf, prof]))).rejects.toThrow(/não encontrado/);
  });
});

describe("notificações e push", () => {
  it("usuário lê e marca as próprias; o despacho de push é só do servidor", async () => {
    const minhas = await como(db, aluno, async () => (await db.query("select * from engajamento.notificacao")).rows);
    expect(minhas.length).toBeGreaterThan(0);
    expect(minhas.every((n) => n.usuario_id === aluno)).toBe(true);
    await como(db, aluno, () => db.query("select engajamento.marcar_notificacoes_lidas()"));
    const nao = await q1("select count(*)::int as n from engajamento.notificacao where usuario_id = $1 and lida_em is null", [aluno]);
    expect(nao.n).toBe(0);

    await como(db, aluno, () => db.query("select engajamento.salvar_inscricao_push('https://push.exemplo/abc', 'p', 'a')"));
    await expect(como(db, aluno, () => db.query("select * from engajamento.push_pendentes()"))).rejects.toThrow(/permission/);
    const pend = await db.query("select * from engajamento.push_pendentes()");
    expect(pend.rows.some((r) => r.endpoint === "https://push.exemplo/abc")).toBe(true);
  });
});
