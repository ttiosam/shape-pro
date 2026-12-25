import Link from "next/link";
import { loja, usuarioAtual } from "@/lib/dados";
import { andamento, chamadaDoProduto, diaCurto, diaEHora, meioDia, urlTemporada, type ProdutoTemporada, type Temporada } from "@/lib/temporadas";
import { ArtePadrao, VideoLancamento } from "@/components/Temporada";

export const dynamic = "force-dynamic";
export const metadata = { title: "Temporada" };

function Acessos({ p }: { p: ProdutoTemporada }) {
  if (!p.abre_geral) return <p className="suave">A data de lançamento sai em breve. Com o pré-save, você recebe o aviso.</p>;
  const meu = p.acessos.find((a) => a.meu);
  const melhor = p.acessos[0];
  const ganho = melhor && !melhor.meu ? melhor.dias_antes - (meu?.dias_antes ?? 0) : 0;
  return (
    <>
      <ol className="acessos">
        {p.acessos.map((a) => (
          <li key={a.plano} className={a.meu ? "meu" : ""}>
            <span className="numero-grande">{diaCurto(a.abre!)}</span>
            <span>
              <strong>{a.meu ? `${a.plano}, seu plano` : a.plano}</strong>
              <span>
                {a.dias_antes} {a.dias_antes === 1 ? "dia" : "dias"} antes de todo mundo
              </span>
            </span>
          </li>
        ))}
        <li className={meu ? "" : "meu"}>
          <span className="numero-grande">{diaCurto(p.abre_geral)}</span>
          <span>
            <strong>Lançamento geral</strong>
            <span>para todo mundo, enquanto durar</span>
          </span>
        </li>
      </ol>
      {ganho > 0 && !p.aberto && (
        <Link href="/app/planos" className="botao secundario">
          Entrar {ganho} {ganho === 1 ? "dia" : "dias"} antes com o {melhor!.plano}
        </Link>
      )}
    </>
  );
}

function Missao({ nome, feito, meta }: { nome: string; feito: number; meta: number }) {
  return (
    <li>
      <span className="linha" style={{ justifyContent: "space-between" }}>
        <span>{nome}</span>
        <span className="suave">
          {Math.min(feito, meta)} de {meta}
        </span>
      </span>
      <span className="barra fina">
        <span style={{ width: `${Math.min(1, feito / meta) * 100}%` }} />
      </span>
    </li>
  );
}

export default async function PaginaTemporada({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t: id } = await searchParams;
  const usuario = await usuarioAtual();
  const { data } = await (await loja()).rpc("ver_temporada", { p_temporada: id ?? null });
  const t = data as Temporada | null;
  if (!t)
    return (
      <main className="temporada">
        <Link href="/app" className="voltar">← Início</Link>
        <h1>Temporada</h1>
        <p>Nenhuma temporada no ar agora. A próxima aparece no seu Início.</p>
      </main>
    );
  const a = andamento(t);
  const capa = urlTemporada(t.capa_path);
  const selo = urlTemporada(t.selo_path);
  const m = t.missoes;
  const temVideo = !!(t.video_youtube || t.video_path);
  return (
    <main className="temporada">
      <Link href={usuario.papel === "admin" ? `/admin/temporadas/${t.id}` : "/app"} className="voltar">
        ← {usuario.papel === "admin" ? "Voltar ao admin" : "Início"}
      </Link>
      {t.status === "rascunho" && <p className="aviso">Prévia: esta temporada ainda é rascunho e só você, administrador, vê.</p>}
      <h1 className="sr">Temporada {t.numero}: {t.nome}</h1>
      <div className="capa-temporada">
        {capa ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={capa} alt="" width={1080} height={1080} />
        ) : (
          <ArtePadrao nome={t.nome} numero={t.numero} />
        )}
        <div className="periodo">
          <span className="linha" style={{ justifyContent: "space-between" }}>
            <span>{diaCurto(meioDia(t.inicio))}</span>
            <strong>{a.acabou ? "Encerrada" : a.comecou ? `Semana ${a.semana} de ${a.semanas}` : "Começa em breve"}</strong>
            <span>{diaCurto(meioDia(t.fim))}</span>
          </span>
          <span className="barra fina">
            <span style={{ width: `${a.fracao * 100}%` }} />
          </span>
        </div>
      </div>
      {t.chamada && <p className="chamada-temporada">{t.chamada}</p>}

      {temVideo && (
        <section>
          <h2>Vídeo de lançamento</h2>
          <VideoLancamento t={t} />
        </section>
      )}

      {t.conteudos.length > 0 && (
        <section>
          <h2>O que rola na temporada</h2>
          {t.conteudos.map((c) => {
            const imagem = urlTemporada(c.imagem_path);
            return (
              <article key={c.id} className="cartao conteudo-temporada">
                {imagem && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imagem} alt="" width={1080} height={720} loading="lazy" />
                )}
                <h3>{c.titulo}</h3>
                {(c.quando || c.onde) && <p className="quando">{[c.quando && diaEHora(c.quando), c.onde].filter(Boolean).join(" · ")}</p>}
                {c.texto && <p className="texto">{c.texto}</p>}
                {c.link_url && (
                  <a className="botao secundario" href={c.link_url} target="_blank" rel="noopener noreferrer">
                    {c.link_texto || "Saber mais"}
                  </a>
                )}
              </article>
            );
          })}
        </section>
      )}

      {t.produtos.map((p) => (
        <section key={p.id}>
          <h2>{p.nome}</h2>
          <div className="cartao pilha">
            {p.descricao && <p style={{ margin: 0 }}>{p.descricao}</p>}
            <p className="suave" style={{ margin: 0 }}>
              {p.pre_save && !p.aberto ? "Pré-save feito, " : ""}
              <span className={p.pre_save && !p.aberto ? "" : "inicial"}>{chamadaDoProduto(p, t.hoje)}</span>.
            </p>
            <Link href={`/app/temporada/produto/${p.id}?t=${t.id}`} className="botao" style={{ textAlign: "center" }}>
              {p.reservas.length > 0 ? "Ver minha reserva" : p.aberto && p.preco_centavos ? "Reservar agora" : p.pre_save ? "Ver meu pré-save" : "Ver e fazer pré-save"}
            </Link>
          </div>
          <h2>Quem compra primeiro</h2>
          <Acessos p={p} />
        </section>
      ))}

      {(m.treinos_meta || m.semanas_meta) && (
        <section>
          <h2>Missões da temporada</h2>
          <ul className="cartao missoes">
            {m.treinos_meta && <Missao nome={`Fazer ${m.treinos_meta} treinos`} feito={m.treinos} meta={m.treinos_meta} />}
            {m.semanas_meta && <Missao nome={`Bater a meta em ${m.semanas_meta} semanas`} feito={m.semanas} meta={m.semanas_meta} />}
          </ul>
          <div className="cartao selo-temporada">
            {selo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={selo} alt="" width={76} height={76} className={t.selo_em ? "" : "bloqueado"} />
            ) : (
              <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true" className={t.selo_em ? "" : "bloqueado"}>
                <path d="M38 3l30 17v36L38 73 8 56V20z" fill="#00171F" stroke="#00A7E1" strokeWidth="3" />
                <path d="M16 52C32 48 46 38 60 24M20 40C32 37 42 30 52 20" fill="none" stroke="#7FD3F0" strokeWidth="5" strokeLinecap="round" />
              </svg>
            )}
            <span>
              <strong className="titulo-cartao">Selo {t.nome}</strong>
              <span className="suave">
                {t.selo_em ? "É seu. Ele fica no seu perfil." : `Complete as missões até ${diaCurto(meioDia(t.fim))}. Depois ele não volta.`}
              </span>
            </span>
          </div>
          {t.selo_em && (
            <Link className="botao" href={`/app/comunidade/stories?chave=${encodeURIComponent(`temporada:${t.id}`)}`}>
              Card para Stories
            </Link>
          )}
        </section>
      )}
    </main>
  );
}
