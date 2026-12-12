import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, documentosVigentes, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let rt: string;
let prof: string;
let outroProf: string;
let aluno: string;
let contador = 800000;

async function profissionalAtivo(): Promise<string> {
  const id = await criarUsuario(db, { nome: `Prof ${contador}` });
  contador += 1;
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, $2, 'CE')", [id, `${contador}-G`]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [id]));
  return id;
}

const novaAvaliacao = () =>
  como(db, prof, async () => (await db.query("select saude.criar_avaliacao($1) as id", [aluno])).rows[0].id as string);

const comoProf = <T>(fn: () => Promise<T>) => como(db, prof, fn);

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  rt = await profissionalAtivo();
  await como(db, admin, () => db.query("select core.definir_responsavel_tecnico($1, true)", [rt]));
  for (const t of ["flexoes_1min", "rm_estimado", "wells"]) {
    await como(db, rt, () => db.query("select saude.aprovar('teste', $1)", [t]));
  }
  prof = await profissionalAtivo();
  outroProf = await profissionalAtivo();
  aluno = await criarUsuario(db, { nome: "Aluna Postural", sexo: "feminino", data_nascimento: "1992-08-01" });
  await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, prof]));
});
afterAll(async () => {
  await db.end();
});

describe("avaliação postural", () => {
  it("grava achados válidos e recusa vista ou grau inválidos", async () => {
    const id = await novaAvaliacao();
    const postural = {
      achados: [{ vista: "lateral_direita", regiao: "Cabeça", desvio: "Anteriorização", grau: "moderado" }],
      observacoes: "Sem dor.",
    };
    await comoProf(() => db.query("select saude.salvar_postural($1, $2)", [id, JSON.stringify(postural)]));
    const lida = await comoProf(async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(lida.postural).toEqual(postural);

    await expect(
      comoProf(() =>
        db.query("select saude.salvar_postural($1, $2)", [
          id,
          JSON.stringify({ achados: [{ vista: "superior", desvio: "x", grau: "leve" }] }),
        ]),
      ),
    ).rejects.toThrow(/Vista inválida/);
    await expect(
      comoProf(() =>
        db.query("select saude.salvar_postural($1, $2)", [
          id,
          JSON.stringify({ achados: [{ vista: "anterior", desvio: "x", grau: "grave" }] }),
        ]),
      ),
    ).rejects.toThrow(/Grau inválido/);
  });

  it("outro profissional não grava postural", async () => {
    const id = await novaAvaliacao();
    await expect(
      como(db, outroProf, () => db.query("select saude.salvar_postural($1, '{}')", [id])),
    ).rejects.toThrow(/Só o profissional/);
  });
});

describe("fotos da avaliação", () => {
  it("exigem o consentimento de fotos do aluno", async () => {
    const id = await novaAvaliacao();
    await expect(
      comoProf(() => db.query("select saude.registrar_foto($1, 'anterior', $2)", [id, `${aluno}/fotos/a.jpg`])),
    ).rejects.toThrow(/não autorizou fotos/);

    const docs = await documentosVigentes(db);
    await como(db, aluno, () => db.query("select core.aceitar_documento($1)", [docs.consentimento_fotos]));
    const foto = await comoProf(async () =>
      (await db.query("select saude.registrar_foto($1, 'anterior', $2) as id", [id, `${aluno}/fotos/a.jpg`])).rows[0].id,
    );
    const lida = await comoProf(async () => (await db.query("select saude.ler_avaliacao($1) as a", [id])).rows[0].a);
    expect(lida.consentimento_fotos).toBe(true);
    expect(lida.fotos).toHaveLength(1);
    expect(lida.fotos[0].vista).toBe("anterior");

    const path = await comoProf(async () => (await db.query("select saude.remover_foto($1) as p", [foto])).rows[0].p);
    expect(path).toBe(`${aluno}/fotos/a.jpg`);
  });

  it("caminho precisa estar na pasta de fotos do próprio aluno", async () => {
    const id = await novaAvaliacao();
    await expect(
      comoProf(() => db.query("select saude.registrar_foto($1, 'anterior', $2)", [id, `${outroProf}/fotos/a.jpg`])),
    ).rejects.toThrow(/check constraint/);
  });

  it("assinatura trava fotos e postural; a correção copia os dois", async () => {
    const id = await novaAvaliacao();
    await comoProf(async () => {
      await db.query("select saude.salvar_postural($1, $2)", [
        id,
        JSON.stringify({ achados: [{ vista: "posterior", regiao: "Ombros", desvio: "Assimetria", grau: "leve" }] }),
      ]);
      await db.query("select saude.registrar_foto($1, 'posterior', $2)", [id, `${aluno}/fotos/p.jpg`]);
      await db.query("select saude.assinar_avaliacao($1)", [id]);
    });
    await expect(
      comoProf(() => db.query("select saude.registrar_foto($1, 'anterior', $2)", [id, `${aluno}/fotos/b.jpg`])),
    ).rejects.toThrow(/assinada/);
    await expect(comoProf(() => db.query("select saude.salvar_postural($1, '{}')", [id]))).rejects.toThrow(/assinada/);

    const nova = await comoProf(async () =>
      (await db.query("select saude.corrigir_avaliacao($1, 'Foto lateral faltando') as id", [id])).rows[0].id,
    );
    const lida = await comoProf(async () => (await db.query("select saude.ler_avaliacao($1) as a", [nova])).rows[0].a);
    expect(lida.fotos).toHaveLength(1);
    expect(lida.postural.achados[0].desvio).toBe("Assimetria");
    // A versão assinada ainda usa a foto: remover da correção não apaga o arquivo.
    const p = await comoProf(async () => (await db.query("select saude.remover_foto($1) as p", [lida.fotos[0].id])).rows[0].p);
    expect(p).toBeNull();
  });
});

describe("Borg e experiência de treino", () => {
  it("Borg só em testes que o pedem, entre 0 e 10", async () => {
    const id = await novaAvaliacao();
    await comoProf(() =>
      db.query("select saude.salvar_teste($1, 'flexoes_1min', $2)", [
        id,
        JSON.stringify([{ campo: "flexoes_1min", valor: 22 }, { campo: "borg", valor: 7 }]),
      ]),
    );
    await expect(
      comoProf(() =>
        db.query("select saude.salvar_teste($1, 'flexoes_1min', $2)", [id, JSON.stringify([{ campo: "borg", valor: 11 }])]),
      ),
    ).rejects.toThrow(/Borg deve ficar entre 0 e 10/);
    await expect(
      comoProf(() => db.query("select saude.salvar_teste($1, 'wells', $2)", [id, JSON.stringify([{ campo: "borg", valor: 3 }])])),
    ).rejects.toThrow(/não registra Borg/);
  });

  it("1RM estimado exige experiência de treino na anamnese", async () => {
    const id = await novaAvaliacao();
    const rm = JSON.stringify([
      { campo: "rm_carga", valor: 60 },
      { campo: "rm_reps", valor: 8 },
    ]);
    await expect(comoProf(() => db.query("select saude.salvar_teste($1, 'rm_estimado', $2)", [id, rm]))).rejects.toThrow(
      /experiência de treino/,
    );
    await comoProf(async () => {
      await db.query("select saude.atualizar_avaliacao($1, p_anamnese => $2)", [id, JSON.stringify({ experiencia_treino: true })]);
      await db.query("select saude.salvar_teste($1, 'rm_estimado', $2)", [id, rm]);
    });
  });
});
