import Link from "next/link";
import { Avatar, Coroa } from "./Avatar";
import { RecompartilharAntesDepois } from "./RecompartilharAntesDepois";
import { alternarForca, apagarPost } from "@/lib/comunidade-acoes";
import { quandoRelativo } from "@/lib/comunidade";

export interface PostDoFeed {
  id: string;
  autor_id: string;
  autor_nome: string;
  autor_avatar: string | null;
  autor_nivel: string | null;
  comunidade_id: string | null;
  comunidade_nome: string | null;
  tipo: "texto" | "conquista" | "antes_depois";
  texto: string | null;
  conquista: { tipo: string; titulo: string; detalhe: string; valor: string } | null;
  oculto: boolean;
  criado_em: string;
  reacoes: number;
  comentarios: number;
  reagi: boolean;
  /** Resultado de cliente publicado pelo admin: sai sem o nome de quem publicou. */
  da_moderacao: boolean;
  /** Pode postar nos Stories e baixar a imagem. */
  posso_levar: boolean;
}

/** Selo da conquista dentro do post: o mesmo desenho do card para Stories. */
export function SeloConquista({ c }: { c: NonNullable<PostDoFeed["conquista"]> }) {
  const rotulo = { nivel: "nível", semanas: "semanas", treinos: "treinos", desafio: "desafio", temporada: "selo" }[c.tipo] ?? "";
  const grande = c.tipo === "desafio" || c.tipo === "temporada" ? "✓" : c.valor;
  return (
    <div className="selo-conquista">
      <div className="selo-numero" aria-hidden="true">
        <span>{rotulo}</span>
        <strong>{grande.length > 6 ? grande.slice(0, 1) : grande}</strong>
      </div>
      <div>
        <strong className="titulo-cartao">{c.titulo}</strong>
        <span>{c.detalhe}</span>
      </div>
    </div>
  );
}

export function CartaoPost({
  post,
  eu,
  voltar = "/app/comunidade",
  compacto = false,
  modero = false,
}: {
  post: PostDoFeed;
  eu: string;
  voltar?: string;
  compacto?: boolean;
  /** Quem modera pode apagar o post de outra pessoa. */
  modero?: boolean;
}) {
  const meu = post.autor_id === eu;
  const destino = `${voltar}#post-${post.id}`;
  const noMenu = post.posso_levar;
  const apagar = (
    <form action={apagarPost}>
      <input type="hidden" name="post" value={post.id} />
      <input type="hidden" name="voltar" value={voltar.includes("/post/") ? (post.comunidade_id ? `/app/comunidade/${post.comunidade_id}` : "/app/comunidade") : voltar} />
      <button type="submit" className={noMenu ? undefined : "pilula"} aria-label="Apagar post">
        Apagar
      </button>
    </form>
  );
  return (
    <article className="cartao post" id={`post-${post.id}`}>
      <header className="post-topo">
        {post.da_moderacao ? <Coroa /> : <Avatar nome={post.autor_nome} path={post.autor_avatar} tamanho={44} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{post.da_moderacao ? "Postado pelo moderador da comunidade" : post.autor_nome}</strong>
          <span className="suave pequeno">
            {post.comunidade_nome ?? "Feed geral"} · {quandoRelativo(post.criado_em)}
            {post.autor_nivel ? ` · ${post.autor_nivel}` : ""}
          </span>
        </div>
        {post.tipo === "conquista" && <span className="etiqueta destaque">Conquista</span>}
        {post.tipo === "antes_depois" && !post.da_moderacao && <span className="etiqueta destaque">Antes e depois</span>}
      </header>
      {post.oculto && <p className="aviso pequeno">Escondido por denúncias, aguardando a moderação. Só você vê.</p>}
      {post.conquista && <SeloConquista c={post.conquista} />}
      {post.tipo === "antes_depois" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/app/comunidade/foto/${post.id}`}
          alt={post.da_moderacao ? "Antes e depois de um cliente" : `Antes e depois de ${post.autor_nome}`}
          className="post-imagem"
          width={1080}
          height={1350}
          loading="lazy"
        />
      )}
      {post.texto && <p className="post-texto">{post.texto}</p>}
      {!compacto && (
        <footer className="post-acoes">
          <form action={alternarForca}>
            <input type="hidden" name="post" value={post.id} />
            <input type="hidden" name="reagi" value={post.reagi ? "1" : "0"} />
            <input type="hidden" name="voltar" value={destino} />
            <button type="submit" className={`pilula${post.reagi ? " ativa" : ""}`} aria-pressed={post.reagi}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill={post.reagi ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 21s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.5-7 10-7 10z" />
              </svg>
              Força · {post.reacoes}
            </button>
          </form>
          <Link href={`/app/comunidade/post/${post.id}`} className="pilula">
            Comentários · {post.comentarios}
          </Link>
          {meu && post.conquista && (
            <Link href={`/app/comunidade/stories?post=${post.id}`} className="pilula ativa">
              Stories
            </Link>
          )}
          {/* Só quem publicou ou, no resultado de cliente, quem modera: a autorização de um membro não vale para outros levarem a foto. */}
          {noMenu ? (
            <RecompartilharAntesDepois post={post.id}>{(meu || modero) && apagar}</RecompartilharAntesDepois>
          ) : (
            (meu || modero) && <div style={{ marginLeft: "auto" }}>{apagar}</div>
          )}
          {!meu && (
            <Link href={`/app/comunidade/post/${post.id}#denunciar`} className="pilula" style={modero ? undefined : { marginLeft: "auto" }} aria-label="Denunciar post">
              Denunciar
            </Link>
          )}
        </footer>
      )}
      {compacto && (
        <Link href={`/app/comunidade/post/${post.id}`} className="pequeno">
          Força · {post.reacoes} · Comentários · {post.comentarios}
        </Link>
      )}
    </article>
  );
}
