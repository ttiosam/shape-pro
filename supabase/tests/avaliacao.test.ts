import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let outroProf: string;
let aluno: string;
let alunoSemConsentimento: string;
let contador = 700000;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [
    id,
    `${contador}-G`,
  ]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

async function modelo(codigo: string): Promise<string> {
  return (await db.query("select id from saude.anamnese_modelo where codigo = $1", [codigo])).rows[0].id;
}

const parqTodosNao = {
  parq_coracao: "nao",
  parq_dor_peito: "nao",
  parq_tontura: "nao",
  parq_doenca_cronica: "nao",
  parq_remedio: "nao",
  parq_osso_articulacao: "nao",
  parq_supervisao: "nao",
};

async function novaAvaliacao(alunoId = aluno): Promise<string> {
  return como(db, prof, async () =>
    (await db.query("select saude.criar_avaliacao($1, 'iniciante') as id", [alunoId])).rows[0].id,
  );
}

const sinais = (pas: number, pad: number) =>
  JSON.stringify([
    { campo: "fc_repouso", valor: 62 },
    { campo: "pas", tentativa: 1, valor: pas },
    { campo: "pas", tentativa: 2, valor: pas },
    { campo: "pad", tentativa: 1, valor: pad },
    { campo: "pad", tentativa: 2, valor: pad },
  ]);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  for (const t of ["sinais_repouso", "antropometria", "dobras_cutaneas", "cooper", "wells"]) {
    await como(db, rt, () => db.query("select saude.aprovar('teste', $1)", [t]));
  }
  await como(db, rt, () => db.query("select saude.aprovar('composicao', 'jp3')"));
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluno Avaliado", sexo: "masculino", data_nascimento: "1996-03-10" });
  alunoSemConsentimento = await criarUsuario(db);
  await como(db, alunoSemConsentimento, () => db.query("select core.revogar_consentimento('consentimento_saude')"));
  await como(db, admin, async () => {
    await db.query("select core.vincular_aluno($1, $2)", [aluno, prof]);
    await db.query("select core.vincular_aluno($1, $2)", [alunoSemConsentimento, prof]);
  });
});
afterAll(async () => {
  await db.end();
});

describe("isolamento dos dados de saúde", () => {
  it("nenhum usuário lê as tabelas de avaliação diretamente", async () => {
    const id = await novaAvaliacao();
    for (const uid of [aluno, prof, admin]) {
      await expect(
        como(db, uid, () => db.query("select * from saude.avaliacao where id = $1", [id])),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("profissional sem vínculo não abre avaliação nem lê dados do aluno", async () => {
    await expect(
      como(db, outroProf, () => db.query("select saude.criar_avaliacao($1)", [aluno])),
    ).rejects.toThrow(/não vinculado/);
    const id = await novaAvaliacao();
    await expect(
      como(db, outroProf, () => db.query("select saude.ler_avaliacao($1)", [id])),
    ).rejects.toThrow(/não vinculado/);
  });

  it("não abre avaliação sem consentimento de saúde do aluno", async () => {
    await expect(
      como(db, prof, () => db.query("select saude.criar_avaliacao($1)", [alunoSemConsentimento])),
    ).rejects.toThrow(/não autorizou/);
  });

  it("cliente não consulta o consentimento de outra pessoa", async () => {
    const r = await como(db, alunoSemConsentimento, () =>
      db.query("select core.tem_consentimento('consentimento_saude', $1) as t", [aluno]),
    );
    expect(r.rows[0].t).toBe(false);
  });

  it("toda leitura fica no log de acesso, visível ao titular", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () => db.query("select saude.ler_avaliacao($1)", [id]));
    const log = await como(db, aluno, () =>
      db.query("select ator_id, acao from saude.log_acesso_saude where recurso_id = $1 order by id", [id]),
    );
    expect(log.rows).toEqual([
      { ator_id: prof, acao: "criar" },
      { ator_id: prof, acao: "ler" },
    ]);
  });
});

describe("anamnese enviada ao aluno", () => {
  it("o aluno responde; PAR-Q com 'sim' fica marcado; o profissional revisa", async () => {
    const envio = await como(db, prof, async () =>
      (await db.query("select saude.enviar_anamnese($1, $2) as id", [aluno, await modelo("parq")])).rows[0].id,
    );
    const pendentes = await como(db, aluno, async () =>
      (await db.query("select status from saude.listar_anamneses()")).rows.map((r) => r.status),
    );
    expect(pendentes).toContain("enviada");

    const sim = await como(db, aluno, async () =>
      (await db.query("select saude.responder_anamnese($1, $2, true) as s", [
        envio,
        JSON.stringify({ ...parqTodosNao, parq_tontura: "sim" }),
      ])).rows[0].s,
    );
    expect(sim).toBe(true);

    const lida = await como(db, prof, async () =>
      (await db.query("select saude.ler_anamnese($1) as a", [envio])).rows[0].a,
    );
    expect(lida.status).toBe("respondida");
    expect(lida.parq_algum_sim).toBe(true);
    expect(lida.preparo_confirmado).toBe(true);

    const revisado = await como(db, prof, async () =>
      (await db.query("select saude.revisar_anamnese($1, $2) as s", [envio, JSON.stringify(parqTodosNao)])).rows[0].s,
    );
    expect(revisado).toBe(false);
    await expect(
      como(db, aluno, () => db.query("select saude.responder_anamnese($1, $2)", [envio, JSON.stringify(parqTodosNao)])),
    ).rejects.toThrow(/já foi revisada/);
  });

  it("perguntas obrigatórias precisam de resposta", async () => {
    const envio = await como(db, prof, async () =>
      (await db.query("select saude.enviar_anamnese($1, $2) as id", [aluno, await modelo("parq")])).rows[0].id,
    );
    await expect(
      como(db, aluno, () => db.query("select saude.responder_anamnese($1, '{}')", [envio])),
    ).rejects.toThrow(/Responda/);
  });

  it("outro aluno não responde nem lê a anamnese", async () => {
    const envio = await como(db, prof, async () =>
      (await db.query("select saude.enviar_anamnese($1, $2) as id", [aluno, await modelo("parq")])).rows[0].id,
    );
    await expect(
      como(db, alunoSemConsentimento, () =>
        db.query("select saude.responder_anamnese($1, $2)", [envio, JSON.stringify(parqTodosNao)]),
      ),
    ).rejects.toThrow(/não encontrada/);
    await expect(
      como(db, alunoSemConsentimento, () => db.query("select saude.ler_anamnese($1)", [envio])),
    ).rejects.toThrow();
  });
});

describe("sessão guiada", () => {
  it("grava respostas e resultados; só testes aprovados", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'antropometria', $2, $3, '1.0.0')", [
        id,
        JSON.stringify([
          { campo: "massa", valor: 80 },
          { campo: "estatura", valor: 180 },
        ]),
        JSON.stringify([{ codigo: "imc", valor: 24.69, unidade: "kg/m²", formula: "massa / (estatura/100)^2" }]),
      ]),
    );
    const a = await como(db, prof, async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(a.respostas).toHaveLength(2);
    expect(a.resultados[0]).toMatchObject({ codigo: "imc", motor_versao: "1.0.0" });
    expect(a.sexo).toBe("masculino");
    expect(a.protocolos_composicao).toEqual(["jp3"]);

    await expect(
      como(db, prof, () => db.query("select saude.salvar_teste($1, 'prancha', '[]')", [id])),
    ).rejects.toThrow(/não aprovado/);
  });

  it("valor fora da faixa fisiológica só entra confirmado", async () => {
    const id = await novaAvaliacao();
    await expect(
      como(db, prof, () =>
        db.query("select saude.salvar_teste($1, 'sinais_repouso', $2)", [id, JSON.stringify([{ campo: "fc_repouso", valor: 250 }])]),
      ),
    ).rejects.toThrow(/fora da faixa/);
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'sinais_repouso', $2)", [
        id,
        JSON.stringify([{ campo: "fc_repouso", valor: 250, confirmado: true }]),
      ]),
    );
  });

  it("só protocolos de composição aprovados", async () => {
    const id = await novaAvaliacao();
    await expect(
      como(db, prof, () => db.query("select saude.atualizar_avaliacao($1, null, '{jp3,jp7}')", [id])),
    ).rejects.toThrow(/aprovados/);
    await como(db, prof, () => db.query("select saude.atualizar_avaliacao($1, null, '{jp3}', 'brozek', 15)", [id]));
  });

  it("outro profissional não altera o rascunho", async () => {
    const id = await novaAvaliacao();
    await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, outroProf]));
    await expect(
      como(db, outroProf, () => db.query("select saude.salvar_teste($1, 'wells', '[]')", [id])),
    ).rejects.toThrow(/Só o profissional/);
    await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, prof]));
  });
});

describe("travas de segurança", () => {
  it("pressão na faixa de hipertensão bloqueia teste máximo até a liberação médica", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () => db.query("select saude.salvar_teste($1, 'sinais_repouso', $2)", [id, sinais(150, 92)]));
    const motivos = await como(db, prof, async () =>
      (await db.query("select saude.atualizar_alertas($1) as m", [id])).rows[0].m,
    );
    expect(motivos).toEqual(["pressao_hipertensao"]);
    await expect(
      como(db, prof, () =>
        db.query("select saude.salvar_teste($1, 'cooper', $2)", [id, JSON.stringify([{ campo: "cooper_distancia", valor: 2400 }])]),
      ),
    ).rejects.toThrow(/avaliação médica/);
    // Teste não máximo continua liberado.
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 25 }])]),
    );

    await expect(
      como(db, prof, () =>
        db.query("select saude.registrar_liberacao_medica($1, '2026-12-01', 'Dra. Exemplo', 'abc', 'x/doc.pdf')", [id]),
      ),
    ).rejects.toThrow(/check constraint/);
    await como(db, prof, () =>
      db.query("select saude.registrar_liberacao_medica($1, '2026-12-01', 'Dra. Exemplo', '12.345/ce', $2)", [
        id,
        `${aluno}/liberacao/doc.pdf`,
      ]),
    );
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'cooper', $2)", [id, JSON.stringify([{ campo: "cooper_distancia", valor: 2400 }])]),
    );
  });

  it("pressão normal não gera alerta; PAR-Q positivo e dor no peito geram", async () => {
    const envio = await como(db, prof, async () =>
      (await db.query("select saude.enviar_anamnese($1, $2) as id", [aluno, await modelo("parq")])).rows[0].id,
    );
    await como(db, aluno, () =>
      db.query("select saude.responder_anamnese($1, $2)", [envio, JSON.stringify({ ...parqTodosNao, parq_dor_peito: "sim" })]),
    );
    const id = await como(db, prof, async () =>
      (await db.query("select saude.criar_avaliacao($1, 'iniciante', 'presencial', $2) as id", [aluno, envio])).rows[0].id,
    );
    await como(db, prof, () => db.query("select saude.salvar_teste($1, 'sinais_repouso', $2)", [id, sinais(118, 76)]));
    const motivos = await como(db, prof, async () =>
      (await db.query("select saude.atualizar_alertas($1) as m", [id])).rows[0].m,
    );
    expect(motivos.sort()).toEqual(["dor_no_peito", "parq_positivo"]);
  });
});

describe("assinatura e versões", () => {
  it("assinatura grava nome e CREF, trava a avaliação e libera para o aluno", async () => {
    const id = await novaAvaliacao();
    await expect(
      como(db, aluno, () => db.query("select saude.ler_avaliacao($1)", [id])),
    ).rejects.toThrow(/não assinada/);
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 20 }])]),
    );
    await como(db, prof, () => db.query("select saude.assinar_avaliacao($1)", [id]));
    const a = await como(db, aluno, async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(a.status).toBe("assinada");
    expect(a.assinatura_cref).toMatch(/^\d+-G\/CE$/);

    await expect(
      como(db, prof, () =>
        db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 30 }])]),
      ),
    ).rejects.toThrow(/assinada/);
    // Nem o dono do banco altera direto.
    await expect(db.query("update saude.avaliacao_resposta set valor = 99 where avaliacao_id = $1", [id])).rejects.toThrow(
      /assinada/,
    );
  });

  it("correção cria nova versão com os dados, e a anterior vira substituída ao assinar", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 20 }])]),
    );
    await como(db, prof, () => db.query("select saude.assinar_avaliacao($1)", [id]));
    await expect(
      como(db, prof, () => db.query("select saude.corrigir_avaliacao($1, '')", [id])),
    ).rejects.toThrow(/motivo/);
    const nova = await como(db, prof, async () =>
      (await db.query("select saude.corrigir_avaliacao($1, 'Wells digitado errado') as id", [id])).rows[0].id,
    );
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [nova, JSON.stringify([{ campo: "wells", valor: 28 }])]),
    );
    await como(db, prof, () => db.query("select saude.assinar_avaliacao($1)", [nova]));
    const r = await db.query("select id, status::text, versao from saude.avaliacao where id in ($1, $2) order by versao", [id, nova]);
    expect(r.rows).toEqual([
      { id, status: "substituida", versao: 1 },
      { id: nova, status: "assinada", versao: 2 },
    ]);
    const lista = await como(db, aluno, async () =>
      (await db.query("select id from saude.listar_avaliacoes()")).rows.map((x) => x.id),
    );
    expect(lista).toContain(nova);
    expect(lista).not.toContain(id);
  });

  it("nova avaliação reaproveita a anamnese da última assinada", async () => {
    const id = await novaAvaliacao();
    await como(db, prof, () =>
      db.query("select saude.atualizar_avaliacao($1, $2)", [id, JSON.stringify({ medicamentos: "Nenhum", sono_horas: 7 })]),
    );
    await como(db, prof, () =>
      db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "wells", valor: 20 }])]),
    );
    await como(db, prof, () => db.query("select saude.assinar_avaliacao($1)", [id]));
    const seguinte = await novaAvaliacao();
    const a = await como(db, prof, async () => (await db.query("select saude.ler_avaliacao($1) as a", [seguinte])).rows[0].a);
    expect(a.anamnese).toEqual({ medicamentos: "Nenhum", sono_horas: 7 });
  });
});

describe("lista de alunos do profissional", () => {
  it("mostra só os vinculados, com consentimento", async () => {
    const r = await como(db, prof, async () => (await db.query("select * from saude.meus_alunos()")).rows);
    const nomes = r.map((x) => x.nome);
    expect(nomes).toContain("Aluno Avaliado");
    const sem = r.find((x) => x.aluno_id === alunoSemConsentimento);
    expect(sem.consentimento_saude).toBe(false);
    await expect(como(db, aluno, () => db.query("select * from saude.meus_alunos()"))).rejects.toThrow(/registro ativo/);
  });
});
