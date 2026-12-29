import Link from "next/link";
import { notFound } from "next/navigation";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { CartaoPost, type PostDoFeed } from "@/components/CartaoPost";
import { Avatar } from "@/components/Avatar";
import { apagarComentario, comentar, denunciar } from "@/lib/comunidade-acoes";
import { MOTIVOS_DENUNCIA, quandoRelativo } from "@/lib/comunidade";
import { Avisos } from "../../Avisos";

export const dynamic = "force-dynamic";

interface Comentario {
  id: string;
  autor_id: string;
  texto: string;
  criado_em: string;
}

export default async function PaginaPost({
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
  const [{ data: feed }, { data: coms }] = await Promise.all([
    eng.rpc("feed", { p_post: id }),
    eng.from("comentario").select("id, autor_id, texto, criado_em").eq("post_id", id).order("criado_em"),
  ]);
  const post = ((feed ?? []) as PostDoFeed[])[0];
  if (!post) notFound();
  const { data: modera } = post.comunidade_id ? await eng.rpc("modera", { p_comunidade: post.comunidade_id }) : { data: eu.papel === "admin" };
  const { data: cliente } = post.da_moderacao && eu.papel === "admin"
    ? await eng.from("post_cliente").select("nome, autorizado_em").eq("post_id", id).maybeSingle()
    : { data: null };
  const comentarios = (coms ?? []) as Comentario[];
  const ids = [...new Set(comentarios.map((c) => c.autor_id))];
  const { data: perfis } = ids.length ? await eng.rpc("perfis_publicos", { p_ids: ids }) : { data: [] };
  const perfil = new Map(((perfis ?? []) as { id: string; nome: string; avatar_path: string | null }[]).map((p) => [p.id, p]));
  const voltar = `/app/comunidade/post/${id}`;

  return (
    <main className="comunidade">
      <Link href={post.comunidade_id ? `/app/comunidade/${post.comunidade_id}` : "/app/comunidade"} className="voltar">
        ← Voltar
      </Link>
      <Avisos erro={erro} ok={ok} />
      <CartaoPost post={post} eu={eu.id} voltar={voltar} modero={Boolean(modera)} />
      {cliente && (
        <p className="cartao pequeno" style={{ margin: 0 }}>
          <strong>Só a administração vê:</strong> cliente {cliente.nome}, autorização declarada em{" "}
          {new Date(cliente.autorizado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
        </p>
      )}

      <section>
        <h2>Comentários</h2>
        <ul className="comentarios">
          {comentarios.map((c) => {
            const p = perfil.get(c.autor_id);
            return (
              <li key={c.id}>
                <Avatar nome={p?.nome ?? "?"} path={p?.avatar_path} tamanho={32} />
                <div style={{ flex: 1 }}>
                  <strong>{p?.nome ?? "Membro"}</strong> <span className="suave pequeno">{quandoRelativo(c.criado_em)}</span>
                  <p style={{ margin: "2px 0 0", whiteSpace: "pre-wrap" }}>{c.texto}</p>
                </div>
                {c.autor_id === eu.id && (
                  <form action={apagarComentario}>
                    <input type="hidden" name="comentario" value={c.id} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <button type="submit" className="pilula">Apagar</button>
                  </form>
                )}
              </li>
            );
          })}
          {comentarios.length === 0 && <li className="suave">Seja o primeiro a comentar.</li>}
        </ul>
        <form action={comentar} className="compor">
          <label className="sr" htmlFor="comentario">Comentário</label>
          <textarea id="comentario" name="texto" rows={2} maxLength={500} placeholder="Mande uma força…" required />
          <input type="hidden" name="post" value={id} />
          <input type="hidden" name="voltar" value={voltar} />
          <button type="submit">Comentar</button>
        </form>
      </section>

      {post.autor_id !== eu.id && (
        <details id="denunciar" className="cartao">
          <summary>Denunciar este post</summary>
          <form action={denunciar} className="formulario" style={{ marginTop: 12 }}>
            <input type="hidden" name="post" value={id} />
            <input type="hidden" name="voltar" value={voltar} />
            <label>
              Motivo
              <select name="motivo" required defaultValue="ofensivo">
                {Object.entries(MOTIVOS_DENUNCIA).map(([v, t]) => (
                  <option key={v} value={v}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Detalhe (opcional)
              <input name="detalhe" maxLength={300} />
            </label>
            <button type="submit">Enviar denúncia</button>
          </form>
        </details>
      )}
    </main>
  );
}
