import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let prof: string;
let aluno: string;

const q1 = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db);
  await tornarAdmin(db, admin);
  prof = await criarUsuario(db, { nome: "Prof Animação" });
  await db.query("insert into core.profissional (usuario_id, cref, cref_uf) values ($1, '777001-G', 'CE')", [prof]);
  await como(db, admin, () => db.query("select core.definir_status_cref($1, 'ativo')", [prof]));
  aluno = await criarUsuario(db, { nome: "Aluno Animação" });
  await como(db, admin, () => db.query("select core.vincular_aluno($1, $2)", [aluno, prof]));
});
afterAll(async () => {
  await db.end();
});

describe("catálogo com animações", () => {
  it("tem os principais exercícios, sem nomes repetidos, com músculos e nomes alternativos", async () => {
    const r = await q1(
      `select count(*)::int as total, count(distinct lower(nome))::int as distintos,
              count(*) filter (where cardinality(musculos) = 0)::int as sem_musculo
         from treino.exercicio where criado_por is null`,
    );
    expect(r.total).toBeGreaterThanOrEqual(85);
    expect(r.distintos).toBe(r.total);
    expect(r.sem_musculo).toBe(0);
    const testa = await q1("select musculos, nomes_alternativos from treino.exercicio where nome = 'Tríceps testa'");
    expect(testa.musculos).toEqual(["triceps"]);
    expect(testa.nomes_alternativos).toContain("EZ Barbell Lying Triceps Extension");
  });

  it("recusa músculo desconhecido", async () => {
    await expect(db.query("update treino.exercicio set musculos = '{coracao}' where nome = 'Prancha'")).rejects.toThrow(/musculos_validos/);
  });

  it("admin define a animação e cria exercício da SHAPE; profissional não", async () => {
    await como(db, admin, () =>
      db.query("update treino.exercicio set animacao_path = $1, animacao_fonte = 'Pacote X' where nome = 'Tríceps testa'", [`${admin}/a.mp4`]),
    );
    const id = await como(db, admin, async () =>
      (await q1("select treino.criar_exercicio_shape('Remada pendlay', 'costas', 'barra', '{dorsal}', '{Pendlay Row}') as id")).id,
    );
    const novo = await q1("select criado_por, compartilhado from treino.exercicio where id = $1", [id]);
    expect(novo).toEqual({ criado_por: null, compartilhado: true });
    await expect(como(db, admin, () => db.query("select treino.criar_exercicio_shape('remada PENDLAY', 'costas', 'barra')"))).rejects.toThrow(
      /Já existe/,
    );
    await expect(como(db, prof, () => db.query("select treino.criar_exercicio_shape('Outro', 'costas', 'barra')"))).rejects.toThrow(
      /administrador/,
    );
    const mudou = await como(db, prof, async () =>
      (await db.query("update treino.exercicio set animacao_path = 'x.mp4' where nome = 'Prancha' returning id")).rowCount,
    );
    expect(mudou).toBe(0);
  });

  it("o programa do aluno traz animação e músculos", async () => {
    const ex = await q1("select id from treino.exercicio where nome = 'Tríceps testa'");
    const alt = await q1("select id from treino.exercicio where nome = 'Tríceps corda'");
    const id = await como(db, prof, async () => {
      const { id } = await q1("select saude.criar_programa($1, 'Braço') as id", [aluno]);
      await db.query("select saude.salvar_programa($1, $2)", [
        id,
        JSON.stringify({ treinos: [{ nome: "A", exercicios: [{ exercicio_id: ex.id, alternativo_id: alt.id, series: 3, repeticoes: "10" }] }], aerobicos: [] }),
      ]);
      await db.query("select saude.publicar_programa($1)", [id]);
      return id as string;
    });
    const p = await como(db, aluno, async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    const e = p.treinos[0].exercicios[0];
    expect(e.exercicio.animacao_path).toBe(`${admin}/a.mp4`);
    expect(e.exercicio.musculos).toEqual(["triceps"]);
    expect(e.alternativo.nome).toBe("Tríceps corda");
    expect(e.alternativo.animacao_path).toBeNull();
  });
});

describe("modelo 3D", () => {
  it("tríceps testa tem animação própria e modelo 3D, e o programa devolve o caminho", async () => {
    const r = await q1("select animacao_path, modelo_3d_path, animacao_fonte from treino.exercicio where nome = 'Tríceps testa'");
    expect(r.modelo_3d_path).toBe("/exercicios/triceps-testa.glb");
    const ex = await q1("select id from treino.exercicio where nome = 'Tríceps testa'");
    const id = await como(db, prof, async () => {
      const { id } = await q1("select saude.criar_programa($1, 'Braço 3D') as id", [aluno]);
      await db.query("select saude.salvar_programa($1, $2)", [
        id,
        JSON.stringify({ treinos: [{ nome: "A", exercicios: [{ exercicio_id: ex.id, series: 3, repeticoes: "10" }] }], aerobicos: [] }),
      ]);
      await db.query("select saude.publicar_programa($1)", [id]);
      return id as string;
    });
    const p = await como(db, aluno, async () => (await q1("select saude.ler_programa($1) as p", [id])).p);
    expect(p.treinos[0].exercicios[0].exercicio.modelo_3d_path).toBe("/exercicios/triceps-testa.glb");
  });

  it("primeiro grupo de 5 exercícios tem vídeo, capa e modelo 3D próprios", async () => {
    const { rows } = await db.query(
      "select nome, animacao_path, animacao_capa_path, modelo_3d_path, animacao_fonte from treino.exercicio where criado_por is null and nome = any($1) order by nome",
      [["Supino reto com barra", "Rosca martelo", "Puxada frontal", "Agachamento livre", "Levantamento terra"]],
    );
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.modelo_3d_path).toMatch(/^\/exercicios\/[a-z-]+\.glb$/);
      expect(r.animacao_path).toBe(r.modelo_3d_path.replace(".glb", ".mp4"));
      expect(r.animacao_capa_path).toBe(r.modelo_3d_path.replace(".glb", ".jpg"));
      expect(r.animacao_fonte).toBe("Meu Shape (animação própria)");
    }
  });
});
