import Link from "next/link";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { CartaoPost, type PostDoFeed } from "@/components/CartaoPost";
import { Avatar, Coroa } from "@/components/Avatar";
import { entrarComunidade, sairComunidade } from "@/lib/comunidade-acoes";
import { CORES_COMUNIDADE } from "@/lib/comunidade";
import { Compor } from "../Compor";
import { Avisos } from "../Avisos";

export const dynamic = "force-dynamic";

async function aprovar(form: FormData) {
  "use server";
  const comunidade = String(form.get("comunidade"));
  await (await engajamento()).rpc("aprovar_membro", { p_comunidade: comunidade, p_usuario: String(form.get("usuario")) });
  revalidatePath(`/app/comunidade/${comunidade}`);
}

export default async function PaginaComunidade({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { erro, ok } = await searchParams;
  const eu = await usuarioAtual();
  const eng = await engajamento();
  const [{ data: lista }, { data: feed }, { data: modera }, { data: opcoes }] = await Promise.all([
    eng.rpc("listar_comunidades"),
    eng.rpc("feed", { p_comunidade: id, p_limite: 30 }),
    eng.rpc("modera", { p_comunidade: id }),
    eng.from("comunidade").select("antes_depois").eq("id", id).maybeSingle(),
  ]);
  const c = ((lista ?? []) as { id: string; nome: string; descricao: string | null; sigla: string; cor: string; fechada: boolean; membros: number; minha_situacao: string | null }[]).find((x) => x.id === id);
  if (!c) notFound();
  const posts = (feed ?? []) as PostDoFeed[];
  const membro = c.minha_situacao === "ativo";
  const voltar = `/app/comunidade/${id}`;

  let pendentes: { id: string; nome: string; avatar_path: string | null }[] = [];
  if (modera) {
    const { data: m } = await eng.from("membro_comunidade").select("usuario_id").eq("comunidade_id", id).eq("status", "pendente");
    const ids = ((m ?? []) as { usuario_id: string }[]).map((x) => x.usuario_id);
    if (ids.length) {
      const { data: perfis } = await eng.rpc("perfis_publicos", { p_ids: ids });
      pendentes = (perfis ?? []) as typeof pendentes;
    }
  }

  return (
    <main className="comunidade">
      <Link href="/app/comunidade/grupos" className="voltar">← Comunidades</Link>
      <header className="comunidade-cartao grande" style={{ background: CORES_COMUNIDADE[c.cor] ?? CORES_COMUNIDADE.azul }}>
        <span className="sigla">{c.sigla}</span>
        <div className="comunidade-info">
          <h1 style={{ margin: 0 }}>{c.nome}</h1>
          <span>
            {c.membros} {Number(c.membros) === 1 ? "membro" : "membros"}
            {c.fechada ? " · grupo fechado" : ""}
          </span>
        </div>
      </header>
      {c.descricao && <p>{c.descricao}</p>}
      <Avisos erro={erro} ok={ok} />

      {membro ? (
        <>
          <Compor eu={eu} comunidade={id} voltar={voltar} />
          {opcoes?.antes_depois && (
            <Link href={`${voltar}/antes-depois`} className="cartao-cor azul convite-antes-depois">
              <span className="icone-quadrado" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="7" height="14" rx="2" />
                  <rect x="14" y="5" width="7" height="14" rx="2" />
                </svg>
              </span>
              <span>
                <strong className="titulo-cartao">Criar meu antes e depois</strong>
                <span>Junte duas fotos numa imagem pronta para postar</span>
              </span>
            </Link>
          )}
        </>
      ) : c.minha_situacao === "pendente" ? (
        <p className="cartao">Seu pedido para entrar foi enviado. Um moderador vai aprovar.</p>
      ) : (
        <form action={entrarComunidade} className="cartao linha" style={{ justifyContent: "space-between" }}>
          <span>{c.fechada ? "Grupo fechado: peça para entrar e ver os posts." : "Entre para postar e comentar."}</span>
          <input type="hidden" name="comunidade" value={id} />
          <input type="hidden" name="voltar" value={voltar} />
          <button type="submit">{c.fechada ? "Pedir para entrar" : "Entrar"}</button>
        </form>
      )}

      {eu.papel === "admin" && opcoes?.antes_depois && (
        <Link href={`${voltar}/antes-depois?cliente=1`} className="cartao-cor marinho convite-antes-depois">
          <Coroa tamanho={48} />
          <span>
            <strong className="titulo-cartao">Publicar resultado de um cliente</strong>
            <span>Para quem ainda não está no app. Sai em nome da moderação</span>
          </span>
        </Link>
      )}

      {pendentes.length > 0 && (
        <section className="cartao">
          <h2 style={{ marginTop: 0 }}>Pedidos para entrar</h2>
          {pendentes.map((p) => (
            <form key={p.id} action={aprovar} className="linha" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <span className="linha">
                <Avatar nome={p.nome} path={p.avatar_path} tamanho={36} /> {p.nome}
              </span>
              <input type="hidden" name="comunidade" value={id} />
              <input type="hidden" name="usuario" value={p.id} />
              <button type="submit">Aprovar</button>
            </form>
          ))}
        </section>
      )}

      <div className="feed">
        {posts.map((p) => (
          <CartaoPost key={p.id} post={p} eu={eu.id} voltar={voltar} modero={Boolean(modera)} />
        ))}
        {posts.length === 0 && (c.fechada && !membro ? null : <p className="suave">Ninguém postou aqui ainda. Que tal ser o primeiro?</p>)}
      </div>

      {membro && (
        <form action={sairComunidade}>
          <input type="hidden" name="comunidade" value={id} />
          <input type="hidden" name="voltar" value="/app/comunidade/grupos" />
          <button type="submit" className="secundario">Sair da comunidade</button>
        </form>
      )}
    </main>
  );
}
