import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const aqui = dirname(fileURLToPath(import.meta.url));
const raizSupabase = join(aqui, "..", "..");

export const URL_ADMIN =
  process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";
export const NOME_BANCO = process.env.TEST_DATABASE_NAME ?? "shape_test";

export default async function setup() {
  const admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await admin.query(`drop database if exists ${NOME_BANCO} with (force)`);
  await admin.query(`create database ${NOME_BANCO}`);
  await admin.end();

  const url = new URL(URL_ADMIN);
  url.pathname = `/${NOME_BANCO}`;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  await db.query(readFileSync(join(aqui, "..", "auth_stub.sql"), "utf8"));
  const pasta = join(raizSupabase, "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await db.query(readFileSync(join(pasta, arquivo), "utf8"));
    } catch (e) {
      throw new Error(`Falha ao aplicar ${arquivo}: ${(e as Error).message}`);
    }
  }
  for (const seed of ["seed.sql", "seed_protocolos.sql", "seed_treino.sql"]) {
    await db.query(readFileSync(join(raizSupabase, seed), "utf8"));
  }
  await db.end();
  process.env.TEST_DATABASE_URL = url.toString();
}
