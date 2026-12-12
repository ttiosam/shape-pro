import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let contador = 200000;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
const comoAdmin = <T>(fn: () => Promise<T>) => como(db, admin, fn);
const conta = async (sql: string, params: unknown[]) => (await q1(`select count(*)::int as n from ${sql}`, params)).n as number;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await comoAdmin(() => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

/** Aluno com plano, avaliação assinada (gera coins), treino publicado e executado e uma mensagem. */
async function alunoCompleto() {
  const id = await criarUsuario(db, { nome: `Titular Fictício ${contador++}`, telefone: "85999990000" });
  await comoAdmin(async () => {
    await db.query("select core.vincular_aluno($1, $2)", [id, prof]);
    await db.query("select core.ativar_assinatura_manual($1, 'performance', 'mensal')", [id]);
  });
  const avaliacao = await como(db, prof, async () => {
    const { id: av } = await q1("select saude.criar_avaliacao($1) as id", [id]);
    await db.query("select saude.salvar_teste($1, 'antropometria', $2)", [av, JSON.stringify([{ campo: "massa", valor: 72 }])]);
    await db.query("select saude.assinar_avaliacao($1)", [av]);
    return av as string;
  });
  const ex = (await q1("select id from treino.exercicio order by nome limit 1")).id as string;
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
  const exec = randomUUID();
  await como(db, id, async () => {
    await db.query("select saude.iniciar_execucao($1, $2, now() - interval '40 minutes')", [exec, treino.id]);
    await db.query("select saude.registrar_serie($1, $2, 1, 10, 20)", [exec, treino.exercicio]);
    await db.query("select saude.concluir_execucao($1)", [exec]);
    const { conversa_id } = await q1("select * from engajamento.abrir_conversa()");
    await db.query("select engajamento.enviar_mensagem($1, 'Mensagem de teste')", [conversa_id]);
  });
  await db.query(
    `insert into saude.liberacao_medica (aluno_id, data_liberacao, medico_nome, crm, documento_path, registrado_por)
     values ($1, current_date, 'Médica Fictícia', '1234/CE', $2, $3)`,
    [id, `${id}/laudos/liberacao.pdf`, prof],
  );
  return { id, avaliacao };
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await comoAdmin(() => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  await como(db, rt, () => db.query("select saude.aprovar('teste', 'antropometria')"));
  prof = await profissionalAtivo();
});
afterAll(async () => {
  await db.end();
});

describe("exportação e transparência", () => {
  it("o titular exporta os próprios dados e a exportação fica registrada", async () => {
    const a = await alunoCompleto();
    const { e } = await como(db, a.id, () => q1("select core.exportar_meus_dados() as e"));
    expect(e.titular).toBe(a.id);
    const d = e.dados;
    expect(d.cadastro.nome).toMatch(/Titular Fictício/);
    expect(d.assinaturas[0]).toMatchObject({ plano: "Performance", status: "ativa" });
    expect(d.avaliacoes).toHaveLength(1);
    expect(d.avaliacoes[0].respostas.some((r: { campo_codigo: string }) => r.campo_codigo === "massa")).toBe(true);
    expect(d.programas_treino[0].treinos[0].exercicios).toHaveLength(1);
    expect(d.execucoes_treino[0].series).toHaveLength(1);
    expect(d.mensagens[0].texto).toBe("Mensagem de teste");
    expect(d.extrato_coins.length).toBeGreaterThan(0);
    expect(d.consentimentos[0]).not.toHaveProperty("ip");
    const log = await conta("saude.log_acesso_saude where titular_id = $1 and acao = 'exportar'", [a.id]);
    expect(log).toBe(1);
    await expect(como(db, null, () => db.query("select core.exportar_meus_dados()"))).rejects.toThrow();
  });

  it("o titular vê quem acessou seus dados de saúde", async () => {
    const a = await alunoCompleto();
    await como(db, prof, () => db.query("select saude.ler_avaliacao($1)", [a.avaliacao]));
    const acessos = await como(db, a.id, async () => (await db.query("select * from saude.acessos_aos_meus_dados()")).rows);
    expect(acessos.some((x) => x.quem.startsWith("Prof") && x.papel === "profissional")).toBe(true);
  });
});

describe("pedido de exclusão", () => {
  it("só um pedido em andamento; o titular pode cancelar; admin é avisado", async () => {
    const a = await alunoCompleto();
    await como(db, a.id, () => db.query("select core.solicitar_exclusao('Não uso mais')"));
    await expect(como(db, a.id, () => db.query("select core.solicitar_exclusao()"))).rejects.toThrow(/em andamento/);
    const aviso = await q1("select titulo from engajamento.notificacao where usuario_id = $1 and tipo = 'sistema' order by criada_em desc", [admin]);
    expect(aviso.titulo).toBe("Pedido de exclusão de dados");
    await como(db, a.id, () => db.query("select core.cancelar_pedido_exclusao()"));
    expect(await conta("core.pedido_exclusao where usuario_id = $1 and status = 'pendente'", [a.id])).toBe(0);
  });

  it("recusa exige motivo e avisa o titular", async () => {
    const a = await alunoCompleto();
    const { id } = await como(db, a.id, () => q1("select core.solicitar_exclusao() as id"));
    await expect(comoAdmin(() => db.query("select core.recusar_exclusao($1, 'não')", [id]))).rejects.toThrow(/motivo/);
    await comoAdmin(() => db.query("select core.recusar_exclusao($1, 'Há uma cobrança contestada em análise.')", [id]));
    const n = await q1("select corpo from engajamento.notificacao where usuario_id = $1 and titulo like 'Resposta ao seu pedido%'", [a.id]);
    expect(n.corpo).toMatch(/contestada/);
  });

  it("executada pelo admin: apaga saúde, treino e engajamento, anonimiza o cadastro e mantém o financeiro", async () => {
    const a = await alunoCompleto();
    const { id } = await como(db, a.id, () => q1("select core.solicitar_exclusao() as id"));
    await expect(como(db, prof, () => db.query("select core.executar_exclusao($1)", [id]))).rejects.toThrow(/administradores/);
    const { paths } = await comoAdmin(() => q1("select core.executar_exclusao($1) as paths", [id]));
    expect(paths).toContain(`${a.id}/laudos/liberacao.pdf`);

    expect(await conta("saude.avaliacao where aluno_id = $1", [a.id])).toBe(0);
    expect(await conta("saude.programa_treino where aluno_id = $1", [a.id])).toBe(0);
    expect(await conta("saude.execucao_treino where aluno_id = $1", [a.id])).toBe(0);
    expect(await conta("saude.liberacao_medica where aluno_id = $1", [a.id])).toBe(0);
    expect(await conta("engajamento.ledger_coins where usuario_id = $1", [a.id])).toBe(0);
    expect(await conta("engajamento.conversa where aluno_id = $1", [a.id])).toBe(0);
    const u = await q1("select nome, email, telefone from core.usuario where id = $1", [a.id]);
    expect(u).toEqual({ nome: "Titular excluído", email: null, telefone: null });
    const ass = await q1("select status from core.assinatura where usuario_id = $1", [a.id]);
    expect(ass.status).toBe("cancelada");
    expect(await conta("core.pedido_exclusao where id = $1 and status = 'concluido'", [id])).toBe(1);
    expect(await conta("core.log_auditoria where acao = 'executar_exclusao' and alvo_id = $1", [a.id])).toBe(1);

    // As travas continuam valendo fora da rotina de exclusão.
    const outro = await alunoCompleto();
    await expect(db.query("delete from engajamento.ledger_coins where usuario_id = $1", [outro.id])).rejects.toThrow(/imutável/);
    await expect(db.query("delete from saude.avaliacao_resposta where avaliacao_id = $1", [outro.avaliacao])).rejects.toThrow(/assinada/);
  });
});

describe("painéis e auditoria", () => {
  it("auditoria só para admin, com filtro por ação e por pessoa", async () => {
    const a = await alunoCompleto();
    await como(db, prof, () => db.query("select saude.ler_avaliacao($1)", [a.avaliacao]));
    await expect(como(db, prof, () => db.query("select * from core.auditoria()"))).rejects.toThrow(/administradores/);
    const linhas = await comoAdmin(async () => (await db.query("select * from core.auditoria(p_usuario => $1)", [a.id])).rows);
    expect(linhas.some((l) => l.origem === "saude" && l.acao === "ler" && l.alvo_id === a.id)).toBe(true);
    expect(linhas.some((l) => l.origem === "sistema" && l.acao === "ativar_assinatura_manual")).toBe(true);
    const so = await comoAdmin(async () => (await db.query("select * from core.auditoria(p_acao => 'ler')")).rows);
    expect(so.every((l) => l.acao === "ler")).toBe(true);
  });

  it("painel do admin traz contagens e receita por plano", async () => {
    await alunoCompleto();
    const { p } = await comoAdmin(() => q1("select core.painel_admin() as p"));
    const perf = p.por_plano.find((x: { codigo: string }) => x.codigo === "performance");
    expect(perf.mensal).toBeGreaterThan(0);
    expect(Number(perf.receita_recorrente_centavos)).toBe(perf.mensal * 22900);
    expect(p.avaliacoes_mes).toBeGreaterThan(0);
    const { s } = await comoAdmin(() => q1("select core.dados_simulador() as s"));
    expect(s.planos.length).toBeGreaterThan(0);
    expect(Number(s.custo_coin_centavos)).toBe(5);
    await expect(como(db, prof, () => db.query("select core.painel_admin()"))).rejects.toThrow();
  });

  it("painel do profissional mostra só a própria carteira", async () => {
    const novo = await alunoCompleto();
    await como(db, prof, () => db.query("select saude.criar_avaliacao($1)", [novo.id]));
    const { p } = await como(db, prof, () => q1("select saude.painel_profissional() as p"));
    expect(p.alunos).toBeGreaterThan(0);
    expect(p.rascunhos).toBeGreaterThanOrEqual(1);
    const outro = await profissionalAtivo();
    const { p: vazio } = await como(db, outro, () => q1("select saude.painel_profissional() as p"));
    expect(vazio).toMatchObject({ alunos: 0, rascunhos: 0, avaliacoes_mes: 0 });
    const cliente = await criarUsuario(db);
    await expect(como(db, cliente, () => db.query("select saude.painel_profissional()"))).rejects.toThrow(/CREF/);
  });
});
