import Link from "next/link";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { CartaoPost, SeloConquista, type PostDoFeed } from "@/components/CartaoPost";
import { publicarConquista } from "@/lib/comunidade-acoes";
import { Abas } from "./Abas";
import { Compor } from "./Compor";
import { Avisos } from "./Avisos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comunidade" };

interface Compartilhavel {
  chave: string;
  tipo: string;
  titulo: string;
  detalhe: string;
  valor: string;
  publicada: boolean;
}

export default async function Comunidade({
  searchParams,
}: {
  searchParams: Promise<{ antes?: string; erro?: string; ok?: string }>;
}) {
  const { antes, erro, ok } = await searchParams;
  const eu = await usuarioAtual();
  const eng = await engajamento();
  const [{ data: feed }, { data: conquistas }] = await Promise.all([
    eng.rpc("feed", { p_antes: antes ?? null, p_limite: 20 }),
    eng.rpc("minhas_conquistas_compartilhaveis"),
  ]);
  const posts = (feed ?? []) as PostDoFeed[];
  const pendentes = ((conquistas ?? []) as Compartilhavel[]).filter((c) => !c.publicada).slice(-3).reverse();

  return (
    <main className="comunidade">
      <h1>Comunidade</h1>
      <Abas ativa="feed" />
      <Avisos erro={erro} ok={ok} />
      <Compor eu={eu} voltar="/app/comunidade" />

      {pendentes.length > 0 && (
        <section>
          <h2>Suas conquistas para mostrar</h2>
          <div className="lista-conquistas">
            {pendentes.map((c) => (
              <form key={c.chave} action={publicarConquista} className="cartao-cor azul conquista-pendente">
                <SeloConquista c={c} />
                <input type="hidden" name="chave" value={c.chave} />
                <input type="hidden" name="voltar" value="/app/comunidade" />
                <button type="submit" className="botao escuro">Publicar no feed</button>
              </form>
            ))}
          </div>
        </section>
      )}

      {posts.length === 0 && !antes && (
        <section className="cartao">
          <strong>O feed ainda está quieto</strong>
          <p className="suave">
            Poste seu treino de hoje ou <Link href="/app/comunidade/grupos">entre numa comunidade</Link> para ver o que a galera está fazendo.
          </p>
        </section>
      )}
      <div className="feed">
        {posts.map((p) => (
          <CartaoPost key={p.id} post={p} eu={eu.id} />
        ))}
      </div>
      {posts.length === 20 && (
        <p>
          <Link className="botao secundario" href={`/app/comunidade?antes=${encodeURIComponent(posts[posts.length - 1]!.criado_em)}`}>
            Ver posts anteriores
          </Link>
        </p>
      )}
    </main>
  );
}
