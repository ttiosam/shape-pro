import { randomUUID } from "node:crypto";
import pg from "pg";

const url = new URL(
  process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5432/postgres",
);
url.pathname = `/${process.env.TEST_DATABASE_NAME ?? "shape_test"}`;

export async function conectar(): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: url.toString() });
  await c.connect();
  return c;
}

export interface MetaCadastro {
  nome?: string;
  data_nascimento?: string;
  sexo?: "masculino" | "feminino";
  telefone?: string;
  aceites?: string[];
}

/** Ids dos documentos vigentes por tipo. */
export async function documentosVigentes(db: pg.Client): Promise<Record<string, string>> {
  const r = await db.query<{ tipo: string; id: string }>(
    "select tipo::text, id from core.documento_legal where vigente",
  );
  return Object.fromEntries(r.rows.map((l) => [l.tipo, l.id]));
}

export async function aceitesObrigatorios(db: pg.Client): Promise<string[]> {
  const r = await db.query<{ id: string }>(
    "select id from core.documento_legal where vigente and obrigatorio",
  );
  return r.rows.map((l) => l.id);
}

/** Cria um usuário como o Supabase Auth faria (insert em auth.users). */
export async function criarUsuario(db: pg.Client, meta: MetaCadastro = {}): Promise<string> {
  const id = randomUUID();
  const completo = {
    nome: "Pessoa Fictícia",
    data_nascimento: "1990-05-10",
    sexo: "feminino",
    aceites: await aceitesObrigatorios(db),
    ...meta,
  };
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
    [id, `${id}@exemplo.test`, completo],
  );
  return id;
}

export async function tornarAdmin(db: pg.Client, id: string) {
  await db.query("update core.usuario set papel = 'admin' where id = $1", [id]);
}

/**
 * Executa `fn` como o usuário `uid` (papel authenticated, com RLS),
 * dentro de uma transação que é desfeita ao final se `desfazer` for true.
 */
export async function como<T>(
  db: pg.Client,
  uid: string | null,
  fn: () => Promise<T>,
  { desfazer = false } = {},
): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${uid ? "authenticated" : "anon"}`);
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(uid ? { sub: uid, role: "authenticated" } : { role: "anon" }),
    ]);
    const r = await fn();
    await db.query(desfazer ? "rollback" : "commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
