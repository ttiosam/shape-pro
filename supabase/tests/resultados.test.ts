import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, documentosVigentes, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let outroProf: string;
let aluno: string;
let outroAluno: string;
let contador = 600000;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

const comoProf = <T>(fn: () => Promise<T>) => como(db, prof, fn);
const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

async function avaliacaoAssinada(massa = 80): Promise<string> {
  return comoProf(async () => {
    const { id } = await q1("select saude.criar_avaliacao($1) as id", [aluno]);
    await db.query("select saude.salvar_teste($1, 'antropometria', $2, $3)", [
      id,
      JSON.stringify([
        { campo: "massa", valor: massa },
        { campo: "estatura", valor: 178 },
      ]),
      JSON.stringify([{ codigo: "imc", valor: massa / 1.78 ** 2, unidade: "kg/m²" }]),
    ]);
    await db.query("select saude.assinar_avaliacao($1)", [id]);
    return id as string;
  });
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  await como(db, rt, () => db.query("select saude.aprovar('teste', 'antropometria')"));
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluno Resultados", sexo: "masculino", data_nascimento: "1990-01-01" });
  outroAluno = await criarUsuario(db, { nome: "Outra Pessoa" });
  await como(db, admin, async () => {
    await db.query("select core.vincular_aluno($1, $2)", [aluno, prof]);
    await db.query("select core.vincular_aluno($1, $2)", [outroAluno, outroProf]);
  });
});
afterAll(async () => {
  await db.end();
});

describe("evolução e reavaliação", () => {
  it("série com medidas e resultados só das avaliações assinadas", async () => {
    await avaliacaoAssinada(82);
    await avaliacaoAssinada(79);
    await comoProf(() => db.query("select saude.criar_avaliacao($1)", [aluno])); // rascunho fica fora
    const serie = await como(db, aluno, async () =>
      (await db.query("select tipo, codigo, valor from saude.serie_evolucao() where codigo in ('massa', 'imc') order by data")).rows,
    );
    expect(serie.filter((s) => s.codigo === "massa").map((s) => Number(s.valor))).toEqual([82, 79]);
    expect(serie.filter((s) => s.codigo === "imc")).toHaveLength(2);
    await expect(
      como(db, outroProf, () => db.query("select * from saude.serie_evolucao($1)", [aluno])),
    ).rejects.toThrow(/não vinculado/);
  });

  it("próxima reavaliação segue o intervalo definido na última assinada", async () => {
    const id = await comoProf(async () => {
      const { id } = await q1("select saude.criar_avaliacao($1) as id", [aluno]);
      await db.query("select saude.definir_reavaliacao($1, 60)", [id]);
      await db.query("select saude.salvar_teste($1, 'antropometria', $2)", [id, JSON.stringify([{ campo: "massa", valor: 78 }])]);
      await db.query("select saude.assinar_avaliacao($1)", [id]);
      return id;
    });
    const { d, esperado } = await como(db, aluno, () =>
      q1("select saude.proxima_reavaliacao() as d, (now() at time zone 'America/Sao_Paulo')::date + 60 as esperado"),
    );
    expect(d).toEqual(esperado);
    await expect(comoProf(() => db.query("select saude.definir_reavaliacao($1, 3)", [id]))).rejects.toThrow();
  });
});

describe("compartilhamento por link", () => {
  it("só avaliação assinada; link lido sem login, com log e contagem", async () => {
    const rascunho = await comoProf(async () => (await q1("select saude.criar_avaliacao($1) as id", [aluno])).id);
    await expect(
      comoProf(() => db.query("select saude.criar_compartilhamento($1)", [rascunho])),
    ).rejects.toThrow(/assinadas/);

    const id = await avaliacaoAssinada(81);
    const token = await como(db, aluno, async () => (await q1("select saude.criar_compartilhamento($1, 24) as t", [id])).t);
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    const lido = await como(db, null, async () => (await q1("select saude.ler_compartilhado($1) as r", [token])).r);
    expect(lido.aluno_nome).toBe("Aluno Resultados");
    expect(lido.fotos).toBeUndefined();
    expect(lido.anamnese).toBeUndefined();
    expect(lido.catalogo.testes.length).toBeGreaterThan(0);

    const links = await como(db, aluno, async () => (await db.query("select * from saude.listar_compartilhamentos($1)", [id])).rows);
    expect(links[0].acessos).toBe(1);
    const log = await como(db, aluno, async () =>
      (await db.query("select acao from saude.log_acesso_saude where recurso = 'compartilhamento' and recurso_id = $1", [links[0].id])).rows,
    );
    expect(log).toEqual([{ acao: "ler" }]);

    await como(db, aluno, () => db.query("select saude.revogar_compartilhamento($1)", [links[0].id]));
    await expect(como(db, null, () => db.query("select saude.ler_compartilhado($1)", [token]))).rejects.toThrow(/expirado/);
    await expect(como(db, null, () => db.query("select saude.ler_compartilhado('qualquer')"))).rejects.toThrow(/expirado/);
  });

  it("anônimo não chama outras funções de saúde", async () => {
    await expect(como(db, null, () => db.query("select * from saude.serie_evolucao($1)", [aluno]))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("terceiros não criam link", async () => {
    const id = await avaliacaoAssinada();
    await expect(como(db, outroAluno, () => db.query("select saude.criar_compartilhamento($1)", [id]))).rejects.toThrow();
  });
});

describe("anexos", () => {
  it("registra no rascunho, trava ao assinar e vai junto na correção", async () => {
    const id = await comoProf(async () => {
      const { id } = await q1("select saude.criar_avaliacao($1) as id", [aluno]);
      await db.query("select saude.registrar_anexo($1, 'laudo_vo2', 'Ergoespirometria', $2)", [id, `${aluno}/anexos/l.pdf`]);
      await db.query("select saude.salvar_teste($1, 'antropometria', $2)", [id, JSON.stringify([{ campo: "massa", valor: 80 }])]);
      await db.query("select saude.assinar_avaliacao($1)", [id]);
      return id;
    });
    await expect(
      comoProf(() => db.query("select saude.registrar_anexo($1, 'exame', 'x', $2)", [id, `${aluno}/anexos/x.pdf`])),
    ).rejects.toThrow(/assinada/);
    const nova = await comoProf(async () => (await q1("select saude.corrigir_avaliacao($1, 'Ajuste do laudo') as id", [id])).id);
    const lida = await comoProf(async () => (await q1("select saude.ler_avaliacao($1) as a", [nova])).a);
    expect(lida.anexos.map((x: { nome: string }) => x.nome)).toEqual(["Ergoespirometria"]);
  });
});

describe("avaliação personalizada", () => {
  it("valida o modelo, aplica no rascunho e grava respostas no formato do modelo", async () => {
    await expect(
      comoProf(() =>
        db.query("select saude.salvar_modelo_personalizado(null, 'Teste ruim', null, $1)", [
          JSON.stringify([{ codigo: "x", rotulo: "X", faixa: { min: 5, max: 1 } }]),
        ]),
      ),
    ).rejects.toThrow(/inválid/);

    const modelo = await comoProf(async () =>
      (
        await q1("select saude.salvar_modelo_personalizado(null, 'Corrida de 400 m', null, $1) as id", [
          JSON.stringify([{ codigo: "tempo_400", rotulo: "Tempo", unidade: "s", faixa: { min: 40, max: 300 }, tentativas: 2 }]),
        ])
      ).id,
    );
    // Outro profissional não vê modelo não compartilhado.
    const visiveis = await como(db, outroProf, async () =>
      (await db.query("select id from saude.modelo_personalizado where id = $1", [modelo])).rows,
    );
    expect(visiveis).toHaveLength(0);

    const id = await comoProf(async () => {
      const { id } = await q1("select saude.criar_avaliacao($1, null, 'personalizada') as id", [aluno]);
      await db.query("select saude.usar_modelo_personalizado($1, $2)", [id, modelo]);
      await db.query("select saude.salvar_personalizado($1, $2)", [
        id,
        JSON.stringify([
          { campo: "tempo_400", tentativa: 1, valor: 92 },
          { campo: "tempo_400", tentativa: 2, valor: 89.5 },
        ]),
      ]);
      return id;
    });
    await expect(
      comoProf(() => db.query("select saude.salvar_personalizado($1, $2)", [id, JSON.stringify([{ campo: "tempo_400", valor: 20 }])])),
    ).rejects.toThrow(/fora da faixa/);
    await expect(
      comoProf(() => db.query("select saude.salvar_personalizado($1, $2)", [id, JSON.stringify([{ campo: "outro", valor: 1 }])])),
    ).rejects.toThrow(/não pertence/);
    const lida = await comoProf(async () => (await q1("select saude.ler_avaliacao($1) as a", [id])).a);
    expect(lida.modelo_personalizado.nome).toBe("Corrida de 400 m");
    expect(lida.respostas.filter((r: { teste_codigo: string }) => r.teste_codigo === "personalizado")).toHaveLength(2);
  });
});

describe("avaliação online", () => {
  it("o aluno envia medidas e fotos; o profissional converte em avaliação", async () => {
    const online = await comoProf(async () => (await q1("select saude.enviar_avaliacao_online($1, 'Pese em jejum') as id", [aluno])).id);
    await expect(
      como(db, aluno, () => db.query("select saude.responder_avaliacao_online($1, $2)", [online, JSON.stringify({ pressao: 12 })])),
    ).rejects.toThrow(/não aceita/);
    await expect(
      como(db, aluno, () =>
        db.query("select saude.responder_avaliacao_online($1, $2, $3)", [
          online,
          JSON.stringify({ massa: 80 }),
          JSON.stringify([{ vista: "anterior", path: `${aluno}/fotos/o.jpg` }]),
        ]),
      ),
    ).rejects.toThrow(/Autorize fotos/);

    const docs = await documentosVigentes(db);
    await como(db, aluno, async () => {
      await db.query("select core.aceitar_documento($1)", [docs.consentimento_fotos]);
      await db.query("select saude.responder_avaliacao_online($1, $2, $3)", [
        online,
        JSON.stringify({ massa: 79.4, perimetro_cintura: 86, observacoes: "Medi em casa" }),
        JSON.stringify([{ vista: "anterior", path: `${aluno}/fotos/o.jpg` }]),
      ]);
    });
    // Outro aluno não responde por ele.
    await expect(
      como(db, outroAluno, () => db.query("select saude.responder_avaliacao_online($1, '{}')", [online])),
    ).rejects.toThrow(/não encontrada/);

    const av = await comoProf(async () => (await q1("select saude.converter_avaliacao_online($1) as id", [online])).id);
    const lida = await comoProf(async () => (await q1("select saude.ler_avaliacao($1) as a", [av])).a);
    expect(lida.origem).toBe("online");
    expect(lida.status).toBe("rascunho");
    expect(lida.fotos).toHaveLength(1);
    expect(lida.observacoes).toContain("Medi em casa");
    expect(lida.respostas.find((r: { campo_codigo: string }) => r.campo_codigo === "massa").valor).toBe(79.4);

    const lista = await como(db, aluno, async () => (await db.query("select status from saude.listar_avaliacoes_online()")).rows);
    expect(lista[0].status).toBe("convertida");
  });
});
