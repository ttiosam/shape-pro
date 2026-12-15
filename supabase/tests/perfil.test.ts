import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario } from "./setup/db";

let db: pg.Client;
beforeAll(async () => {
  db = await conectar();
});
afterAll(async () => {
  await db.end();
});

describe("foto de perfil", () => {
  it("o próprio usuário grava a foto na sua pasta", async () => {
    const id = await criarUsuario(db);
    await como(db, id, () =>
      db.query("update core.usuario set avatar_path = $1 where id = $2", [`${id}/1.jpg`, id]),
    );
    const r = await db.query("select avatar_path from core.usuario where id = $1", [id]);
    expect(r.rows[0].avatar_path).toBe(`${id}/1.jpg`);
  });

  it("recusa caminho fora da pasta do usuário", async () => {
    const id = await criarUsuario(db);
    const outro = await criarUsuario(db);
    await expect(
      como(db, id, () =>
        db.query("update core.usuario set avatar_path = $1 where id = $2", [`${outro}/1.jpg`, id]),
      ),
    ).rejects.toThrow(/usuario_avatar_na_pasta_propria/);
  });

  it("não altera a foto de outra pessoa", async () => {
    const id = await criarUsuario(db);
    const outro = await criarUsuario(db);
    const r = await como(db, id, () =>
      db.query("update core.usuario set avatar_path = null where id = $1", [outro]),
    );
    expect(r.rowCount).toBe(0);
  });
});
