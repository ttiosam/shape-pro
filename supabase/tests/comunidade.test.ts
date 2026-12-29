import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { como, conectar, criarUsuario, tornarAdmin } from "./setup/db";

let db: pg.Client;
let admin: string;
let n = 0;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const nova = () => criarUsuario(db, { nome: `Membro Social ${n++}` });

async function comunidade(fechada = false): Promise<string> {
  return como(db, admin, async () => {
    const r = await q(
      "insert into engajamento.comunidade (nome, sigla, fechada) values ($1, 'CP', $2) returning id",
      [`Corrida ${n++}`, fechada],
    );
    return r[0].id as string;
  });
}

beforeAll(async () => {
  db = await conectar();
  admin = await criarUsuario(db, { nome: "Admin Social" });
  await tornarAdmin(db, admin);
});
afterAll(async () => {
  await db.end();
});

describe("painel do início", () => {
  it("traz meta semanal, sequência e passos do começo", async () => {
    const u = await nova();
    const [{ p }] = await como(db, u, () => q("select engajamento.meu_painel() as p"));
    expect(p).toMatchObject({
      meta_semanal: 3,
      treinos_semana: 0,
      semanas_seguidas: 0,
      dias_treinados: [],
      tem_anamnese: false,
      tem_avaliacao: false,
    });
  });
});

describe("comunidades", () => {
  it("só o admin cria comunidade", async () => {
    const u = await nova();
    await expect(
      como(db, u, () => q("insert into engajamento.comunidade (nome, sigla) values ('Minha', 'MI')")),
    ).rejects.toThrow(/row-level security/);
  });

  it("aberta entra direto; fechada fica pendente até um moderador aprovar", async () => {
    const aberta = await comunidade(false);
    const fechada = await comunidade(true);
    const u = await nova();
    const [{ s: s1 }] = await como(db, u, () => q("select engajamento.entrar_comunidade($1) as s", [aberta]));
    const [{ s: s2 }] = await como(db, u, () => q("select engajamento.entrar_comunidade($1) as s", [fechada]));
    expect([s1, s2]).toEqual(["ativo", "pendente"]);

    await expect(
      como(db, u, () => q("select engajamento.aprovar_membro($1, $2)", [fechada, u])),
    ).rejects.toThrow(/moderadores/);
    await como(db, admin, () => q("select engajamento.aprovar_membro($1, $2)", [fechada, u]));
    const lista = await como(db, u, () => q("select id, membros, minha_situacao from engajamento.listar_comunidades()"));
    expect(lista.find((c) => c.id === fechada)).toMatchObject({ membros: "1", minha_situacao: "ativo" });
  });

  it("posts de comunidade fechada só aparecem para membros", async () => {
    const fechada = await comunidade(true);
    const membro = await nova();
    const fora = await nova();
    await como(db, membro, () => q("select engajamento.entrar_comunidade($1)", [fechada]));
    await como(db, admin, () => q("select engajamento.aprovar_membro($1, $2)", [fechada, membro]));
    await como(db, membro, () =>
      q("insert into engajamento.post (comunidade_id, texto) values ($1, 'Treino fechado hoje')", [fechada]),
    );
    const viu = await como(db, membro, () => q("select id from engajamento.feed($1)", [fechada]));
    const naoViu = await como(db, fora, () => q("select id from engajamento.feed($1)", [fechada]));
    expect(viu).toHaveLength(1);
    expect(naoViu).toHaveLength(0);
    await expect(
      como(db, fora, () =>
        q("insert into engajamento.post (comunidade_id, texto) values ($1, 'Posso?')", [fechada]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("feed", () => {
  it("post de texto usa o autor da sessão, nunca o informado", async () => {
    const u = await nova();
    const outro = await nova();
    await como(db, u, () =>
      q("insert into engajamento.post (texto) values ('Primeiro treino!')"),
    );
    await expect(
      como(db, u, () => q("insert into engajamento.post (autor_id, texto) values ($1, 'Falso')", [outro])),
    ).rejects.toThrow(/permission denied/);
    const [p] = await q("select autor_id from engajamento.post where texto = 'Primeiro treino!'");
    expect(p.autor_id).toBe(u);
  });

  it("ninguém cria post de conquista na mão", async () => {
    const u = await nova();
    await expect(
      como(db, u, () =>
        q("insert into engajamento.post (texto, tipo) values ('Nível Elite', 'conquista')"),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("reação e comentário avisam o autor uma vez", async () => {
    const autor = await nova();
    const fa = await nova();
    const [{ id }] = await como(db, autor, () =>
      q("insert into engajamento.post (texto) values ('Bati 8 km') returning id"),
    );
    await como(db, fa, async () => {
      await q("insert into engajamento.reacao (post_id) values ($1)", [id]);
      await q("insert into engajamento.comentario (post_id, texto) values ($1, 'Boa demais!')", [id]);
    });
    await como(db, fa, () => q("delete from engajamento.reacao where post_id = $1", [id]));
    await como(db, fa, () => q("insert into engajamento.reacao (post_id) values ($1)", [id]));
    const avisos = await q("select titulo from engajamento.notificacao where usuario_id = $1 order by criada_em", [autor]);
    expect(avisos.map((a) => a.titulo)).toEqual([
      "Membro mandou Força no seu post",
      "Membro comentou no seu post",
    ]);
    const [f] = await como(db, autor, () => q("select reacoes, comentarios, reagi from engajamento.feed(null, null, 20, $1)", [id]));
    expect(f).toMatchObject({ reacoes: "1", comentarios: "1", reagi: false });
  });

  it("três denúncias escondem o post até o admin decidir", async () => {
    const autor = await nova();
    const [{ id }] = await como(db, autor, () =>
      q("insert into engajamento.post (texto) values ('Conteúdo ruim') returning id"),
    );
    for (let i = 0; i < 3; i++) {
      const d = await nova();
      await como(db, d, () => q("insert into engajamento.denuncia (post_id, motivo) values ($1, 'ofensivo')", [id]));
    }
    const leitor = await nova();
    expect(await como(db, leitor, () => q("select id from engajamento.feed(null, null, 20, $1)", [id]))).toHaveLength(0);
    expect(await como(db, autor, () => q("select id from engajamento.feed(null, null, 20, $1)", [id]))).toHaveLength(1);

    const [{ id: den }] = await q("select id from engajamento.denuncia where post_id = $1 limit 1", [id]);
    await como(db, admin, () => q("select engajamento.resolver_denuncia($1, false)", [den]));
    expect(await como(db, leitor, () => q("select id from engajamento.feed(null, null, 20, $1)", [id]))).toHaveLength(1);
  });
});

describe("conquistas no feed", () => {
  it("publica só conquista que a pessoa tem, uma vez", async () => {
    const u = await nova();
    await q("insert into engajamento.ledger_xp (usuario_id, evento, referencia, valor) values ($1, 'ajuste', 'teste', 1200)", [u]);
    const lista = await como(db, u, () => q("select chave, titulo, publicada from engajamento.minhas_conquistas_compartilhaveis()"));
    expect(lista).toEqual([{ chave: "nivel:Consistente", titulo: "Cheguei ao nível Consistente", publicada: false }]);

    await como(db, u, () => q("select engajamento.publicar_conquista('nivel:Consistente', 'Valeu, galera!')"));
    await expect(
      como(db, u, () => q("select engajamento.publicar_conquista('nivel:Consistente')")),
    ).rejects.toThrow(/já publicou/);
    await expect(
      como(db, u, () => q("select engajamento.publicar_conquista('nivel:Elite')")),
    ).rejects.toThrow(/não encontrada/);
    const [p] = await q("select tipo, texto, conquista from engajamento.post where autor_id = $1", [u]);
    expect(p).toMatchObject({ tipo: "conquista", texto: "Valeu, galera!", conquista: { tipo: "nivel", valor: "Consistente" } });
  });

  it("posta sozinho ao subir de nível só com a opção ligada", async () => {
    const sem = await nova();
    const com = await nova();
    await como(db, com, () => q("insert into engajamento.config_social (usuario_id, postar_conquistas) values ($1, true)", [com]));
    for (const u of [sem, com]) {
      await q("insert into engajamento.ledger_xp (usuario_id, evento, referencia, valor) values ($1, 'ajuste', 'a', 900)", [u]);
      await q("insert into engajamento.ledger_xp (usuario_id, evento, referencia, valor) values ($1, 'ajuste', 'b', 200)", [u]);
    }
    const posts = await q("select autor_id, chave from engajamento.post where autor_id = any($1)", [[sem, com]]);
    expect(posts).toEqual([{ autor_id: com, chave: "nivel:Consistente" }]);
  });
});

describe("perfis e LGPD", () => {
  it("perfil público mostra só nome, foto e nível", async () => {
    const u = await nova();
    const outro = await nova();
    const [p] = await como(db, outro, () => q("select * from engajamento.perfis_publicos($1)", [[u]]));
    expect(Object.keys(p).sort()).toEqual(["avatar_path", "id", "nivel", "nome"]);
  });

  it("exclusão apaga posts, comentários e participação", async () => {
    const u = await nova();
    const aberta = await comunidade(false);
    await como(db, u, async () => {
      await q("select engajamento.entrar_comunidade($1)", [aberta]);
      await q("insert into engajamento.post (texto) values ('Vou sair')");
      await q("select core.solicitar_exclusao()");
    });
    const admin2 = await criarUsuario(db, { nome: "Outro Admin" });
    await tornarAdmin(db, admin2);
    const [{ id: pedido }] = await q("select id from core.pedido_exclusao where usuario_id = $1", [u]);
    await como(db, admin2, () => q("select core.executar_exclusao($1)", [pedido]));
    const [{ posts, membros }] = await q(
      "select (select count(*) from engajamento.post where autor_id = $1) as posts, (select count(*) from engajamento.membro_comunidade where usuario_id = $1) as membros",
      [u],
    );
    expect([posts, membros]).toEqual(["0", "0"]);
  });
});

describe("antes e depois", () => {
  const publicar = (c: string, u: string, { autorizo = true, imagem = `${u}/${n++}.jpg` } = {}) =>
    como(db, u, async () => (await q("select engajamento.publicar_antes_depois($1, $2, $3) as id", [c, imagem, autorizo]))[0].id as string);
  const entrar = async (c: string, u: string) => {
    await como(db, u, () => q("select engajamento.entrar_comunidade($1)", [c]));
    await como(db, admin, () => q("select engajamento.aprovar_membro($1, $2)", [c, u]));
  };
  const ligar = (c: string, uid = admin, valor = true) =>
    como(db, uid, () => q("update engajamento.comunidade set antes_depois = $2 where id = $1 returning id", [c, valor]));

  it("nasce desligado e só o admin liga", async () => {
    const c = await comunidade();
    const u = await nova();
    await entrar(c, u);
    await expect(publicar(c, u)).rejects.toThrow(/não está ligado/);
    expect(await ligar(c, u)).toHaveLength(0);
    await ligar(c);
    const id = await publicar(c, u);
    const [post] = await como(db, u, () => q("select tipo, texto from engajamento.feed($1)", [c]));
    expect(post).toMatchObject({ tipo: "antes_depois", texto: null });
    // Desligar impede novas imagens e mantém as que já estavam lá.
    await ligar(c, admin, false);
    await expect(publicar(c, u)).rejects.toThrow(/não está ligado/);
    expect(await como(db, u, () => q("select id from engajamento.feed(p_post => $1)", [id]))).toHaveLength(1);
  });

  it("exige ser membro, autorizar e usar a própria imagem", async () => {
    const c = await comunidade();
    const [u, fora] = [await nova(), await nova()];
    await ligar(c);
    await entrar(c, u);
    await expect(publicar(c, fora)).rejects.toThrow(/Entre na comunidade/);
    await expect(publicar(c, u, { autorizo: false })).rejects.toThrow(/Autorize/);
    await expect(publicar(c, u, { imagem: `${fora}/1.jpg` })).rejects.toThrow(/Imagem inválida/);
    await expect(
      como(db, u, () => q("insert into engajamento.post (comunidade_id, tipo, imagem_path) values ($1, 'antes_depois', $2)", [c, `${u}/x.jpg`])),
    ).rejects.toThrow(/permission denied/);
  });

  it("o arquivo só abre para quem pode ver o post, e fecha quando ele é apagado", async () => {
    const c = await comunidade(true);
    const [u, membro, fora] = [await nova(), await nova(), await nova()];
    await ligar(c);
    await entrar(c, u);
    await entrar(c, membro);
    const imagem = `${u}/fechada.jpg`;
    const id = await publicar(c, u, { imagem });
    const ve = (quem: string) => como(db, quem, async () => (await q("select engajamento.pode_ver_imagem($1) as v", [imagem]))[0].v);
    expect([await ve(u), await ve(membro), await ve(fora)]).toEqual([true, true, false]);
    await como(db, u, () => q("delete from engajamento.post where id = $1", [id]));
    expect(await ve(membro)).toBe(false);
  });

  it("resultado de cliente: só o admin publica, em nome da moderação", async () => {
    const c = await comunidade();
    const [u, moderador] = [await nova(), await nova()];
    const doCliente = (quem: string, { nome = "Cliente Fictício", autorizado = true } = {}) =>
      como(db, quem, async () =>
        (await q("select engajamento.publicar_resultado_cliente($1, $2, $3, $4) as id", [c, `${quem}/${n++}.jpg`, nome, autorizado]))[0].id as string);
    await entrar(c, u);
    await entrar(c, moderador);
    await db.query("update engajamento.membro_comunidade set moderador = true where comunidade_id = $1 and usuario_id = $2", [c, moderador]);
    await expect(doCliente(admin)).rejects.toThrow(/não está ligado/);
    await ligar(c);
    await expect(doCliente(u)).rejects.toThrow(/Só o administrador/);
    await expect(doCliente(moderador)).rejects.toThrow(/Só o administrador/);
    await expect(doCliente(admin, { autorizado: false })).rejects.toThrow(/autorização do cliente/);
    await expect(doCliente(admin, { nome: " " })).rejects.toThrow(/nome do cliente/);
    const id = await doCliente(admin);

    const ver = (quem: string) => como(db, quem, async () => (await q("select * from engajamento.feed(p_post => $1)", [id]))[0]);
    expect(await ver(u)).toMatchObject({
      autor_nome: "Moderador da comunidade", autor_avatar: null, autor_nivel: null, da_moderacao: true, posso_levar: false,
    });
    expect([(await ver(moderador)).posso_levar, (await ver(admin)).posso_levar]).toEqual([true, true]);
    // O nome do cliente não chega a quem não é admin.
    const nomes = (quem: string) => como(db, quem, () => q("select nome from engajamento.post_cliente where post_id = $1", [id]));
    expect([await nomes(u), await nomes(moderador), await nomes(admin)]).toEqual([[], [], [{ nome: "Cliente Fictício" }]]);
    // O antes e depois de um membro continua só dele, mesmo para quem modera.
    const meu = await publicar(c, u);
    const levar = (quem: string) => como(db, quem, async () => (await q("select posso_levar, da_moderacao from engajamento.feed(p_post => $1)", [meu]))[0]);
    expect([await levar(u), await levar(moderador)]).toEqual([
      { posso_levar: true, da_moderacao: false },
      { posso_levar: false, da_moderacao: false },
    ]);
    await como(db, admin, () => q("delete from engajamento.post where id = $1", [id]));
    expect(await nomes(admin)).toEqual([]);
  });

  it("aceita denúncia de foto imprópria", async () => {
    const c = await comunidade();
    const [u, v] = [await nova(), await nova()];
    await ligar(c);
    await entrar(c, u);
    const id = await publicar(c, u);
    await como(db, v, () => q("insert into engajamento.denuncia (post_id, motivo) values ($1, 'imagem')", [id]));
  });
});
