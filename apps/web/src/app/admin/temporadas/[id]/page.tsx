import Link from "next/link";
import { notFound } from "next/navigation";
import { loja, planosAtivos } from "@/lib/dados";
import { paraCampo, TAMANHO_UNICO } from "@/lib/temporadas";
import { EnviarArte } from "../EnviarArte";
import { EscolhaBanner } from "../EscolhaBanner";
import {
  criarConteudo, criarProduto, excluirConteudo, excluirProduto, excluirTemporada, publicarTemporada, removerTamanho, salvarAcessos, salvarBannerTipo, salvarConteudo, salvarMissoes, salvarProduto, salvarTemporada, salvarYoutube,
} from "../acoes";

export const dynamic = "force-dynamic";

interface Produto {
  id: string;
  nome: string;
  descricao: string | null;
  foto_path: string | null;
  preco_centavos: number | null;
  abre_geral: string | null;
  unidades_antecipadas: number | null;
  limite_por_pessoa: number;
  horas_reserva: number;
  produto_tamanho: { tamanho: string; ordem: number; quantidade: number }[];
  acesso_antecipado: { plano_id: string; dias_antes: number }[];
}
interface Conteudo {
  id: string;
  titulo: string;
  texto: string | null;
  imagem_path: string | null;
  quando: string | null;
  onde: string | null;
  link_url: string | null;
  link_texto: string | null;
  ordem: number;
}
interface Resumo {
  pre_saves: number;
  reservas_ativas: number;
  retiradas: number;
  vencidas: number;
  por_tamanho: { tamanho: string; quantidade: number; pre_saves: number; disponivel: number }[];
  por_plano: { plano: string; pre_saves: number }[];
}

function Secao({ n, titulo, sub, children }: { n: number; titulo: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="cartao secao-admin">
      <header>
        <span className="numero-secao" aria-hidden>{n}</span>
        <div>
          <h2>{titulo}</h2>
          <p className="suave">{sub}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

export default async function ConfigurarTemporada({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const [{ id }, { erro, ok }] = await Promise.all([params, searchParams]);
  const db = await loja();
  const [{ data: t }, { data: prods }, { data: cont }, planos] = await Promise.all([
    db.from("temporada").select("*").eq("id", id).maybeSingle(),
    db.from("produto_temporada").select("*, produto_tamanho(tamanho, ordem, quantidade), acesso_antecipado(plano_id, dias_antes)").eq("temporada_id", id).order("criado_em"),
    db.from("conteudo_temporada").select("*").eq("temporada_id", id).order("ordem").order("criado_em"),
    planosAtivos(),
  ]);
  if (!t) notFound();
  const conteudos = (cont ?? []) as Conteudo[];
  const produtos = (prods ?? []) as Produto[];
  const resumos = await Promise.all(produtos.map(async (p) => (await db.rpc("resumo_produto_temporada", { p_produto: p.id })).data as Resumo));
  const publicada = t.status === "publicada";

  const falta = [
    t.banner_tipo === "video" && !t.banner_video_path && "vídeo do banner",
    !t.banner_path && "imagem do banner",
    !t.capa_path && "capa da página",
    !t.video_path && !t.video_youtube && "vídeo de lançamento",
    ...produtos.flatMap((p) => [
      !p.foto_path && `foto: ${p.nome}`,
      !p.preco_centavos && `preço: ${p.nome}`,
      !p.abre_geral && `data do lançamento: ${p.nome}`,
      p.produto_tamanho.every((z) => z.quantidade === 0) && `quantidade: ${p.nome}`,
    ]),
  ].filter(Boolean) as string[];

  const noBanner =
    t.banner_tipo === "video" && t.banner_video_path
      ? "o vídeo, sem som"
      : `${t.banner_path ? "a imagem" : "o nome da temporada em um fundo padrão, porque falta a imagem"}${t.banner_tipo === "video" ? ". O vídeo entra assim que você enviar" : ""}`;

  let n = 0;
  return (
    <main>
      <Link href="/admin/temporadas" className="voltar">← Temporadas</Link>
      <div className="cabecalho-pagina">
        <div>
          <h1>{t.nome}</h1>
          <p className="suave">Temporada {t.numero}</p>
        </div>
        <Link href={`/app/temporada?t=${t.id}`} className="botao secundario">Ver como fica no app</Link>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}

      <section className="cartao secao-admin">
        <div className="estado-atual">
          <span className="suave">Hoje:</span>
          <span className={`etiqueta ${publicada ? "ok" : "alerta"}`}>{publicada ? "Publicada" : "Rascunho, só você vê"}</span>
          <span>{falta.length === 0 ? "Tudo preenchido." : `Falta preencher: ${falta.join(", ")}.`}</span>
        </div>
        <div className="acoes-form">
          <form action={publicarTemporada}>
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="publicar" value={String(!publicada)} />
            <button className={publicada ? "secundario" : ""}>{publicada ? "Tirar do ar" : "Publicar para os clientes"}</button>
          </form>
          {!publicada && (
            <span className="suave pequeno">Dá para publicar antes de ter tudo. Sem preço, data ou quantidade, o app mostra “em breve” e ninguém reserva.</span>
          )}
        </div>
      </section>

      <Secao n={++n} titulo="Tema e datas" sub="O banner aparece no Início da publicação até o último dia.">
        <form action={salvarTemporada} className="pilha">
          <input type="hidden" name="id" value={t.id} />
          <div className="campos">
            <label>
              Nome do tema
              <input name="nome" defaultValue={t.nome} required minLength={3} maxLength={40} />
            </label>
            <label>
              Começa em
              <input name="inicio" type="date" defaultValue={t.inicio} required />
            </label>
            <label>
              Termina em
              <input name="fim" type="date" defaultValue={t.fim} required />
            </label>
          </div>
          <label>
            Frase da campanha (opcional)
            <input name="chamada" defaultValue={t.chamada ?? ""} maxLength={200} />
          </label>
          <div className="acoes-form"><button>Salvar</button></div>
        </form>
      </Secao>

      <Secao n={++n} titulo="Banner do Início" sub="Escolha entre vídeo e imagem. Você pode deixar os dois enviados e trocar quando quiser.">
        <div className="estado-atual">
          <span className="suave">O banner mostra:</span>
          <span>{noBanner}.</span>
        </div>
        <form action={salvarBannerTipo} className="pilha" key={t.banner_tipo}>
          <input type="hidden" name="id" value={t.id} />
          <EscolhaBanner atual={t.banner_tipo} />
          <div className="acoes-form"><button>Salvar escolha</button></div>
        </form>
        <div className="artes">
          <EnviarArte tipo="trecho" id={t.id} pasta={t.id} atual={t.banner_video_path} />
          <EnviarArte tipo="banner" id={t.id} pasta={t.id} atual={t.banner_path} />
        </div>
      </Secao>

      <Secao n={++n} titulo="Página da temporada: artes e vídeo" sub="Crie cada arte na medida indicada e anexe aqui. O app não escreve nada por cima delas.">
        <div className="artes">
          <EnviarArte tipo="capa" id={t.id} pasta={t.id} atual={t.capa_path} />
          <EnviarArte tipo="video" id={t.id} pasta={t.id} atual={t.video_path} />
          <EnviarArte tipo="video_capa" id={t.id} pasta={t.id} atual={t.video_capa_path} />
          <EnviarArte tipo="selo" id={t.id} pasta={t.id} atual={t.selo_path} />
        </div>
        <form action={salvarYoutube} className="pilha">
          <input type="hidden" name="id" value={t.id} />
          <label>
            Ou use um link do YouTube (entra no lugar do arquivo de vídeo)
            <input name="link" type="url" defaultValue={t.video_youtube ? `https://youtu.be/${t.video_youtube}` : ""} placeholder="https://youtu.be/..." />
          </label>
          <div className="acoes-form"><button className="secundario">Salvar link</button></div>
        </form>
      </Secao>

      <Secao n={++n} titulo="Conteúdos da temporada" sub="Encontros, desafios, dicas, parcerias: o que rola na campanha. Só o título é obrigatório.">
        {conteudos.map((c) => (
          <div key={c.id} className="arte conteudo-admin">
            <strong>{c.titulo}</strong>
            <div className="artes">
              <EnviarArte tipo="conteudo" id={c.id} pasta={t.id} atual={c.imagem_path} />
            </div>
            <form action={salvarConteudo} className="pilha">
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="conteudo" value={c.id} />
              <div className="campos">
                <label>
                  Título
                  <input name="titulo" defaultValue={c.titulo} required minLength={3} maxLength={80} />
                </label>
                <label>
                  Data e hora
                  <input name="quando" type="datetime-local" defaultValue={paraCampo(c.quando)} />
                </label>
                <label>
                  Lugar
                  <input name="onde" defaultValue={c.onde ?? ""} maxLength={120} />
                </label>
                <label>
                  Posição na página
                  <input name="ordem" type="number" min={0} defaultValue={c.ordem} />
                </label>
              </div>
              <label>
                Texto
                <textarea name="texto" rows={3} defaultValue={c.texto ?? ""} maxLength={1500} />
              </label>
              <div className="campos">
                <label>
                  Link do botão
                  <input name="link_url" type="url" defaultValue={c.link_url ?? ""} placeholder="https://" />
                </label>
                <label>
                  Texto do botão
                  <input name="link_texto" defaultValue={c.link_texto ?? ""} placeholder="Saber mais" maxLength={40} />
                </label>
              </div>
              <div className="acoes-form"><button>Salvar conteúdo</button></div>
            </form>
            <form action={excluirConteudo}>
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="conteudo" value={c.id} />
              <button className="secundario">Remover conteúdo</button>
            </form>
          </div>
        ))}
        <form action={criarConteudo} className="pilha">
          <input type="hidden" name="id" value={t.id} />
          <label>
            Novo conteúdo
            <input name="titulo" placeholder="Título" required minLength={3} maxLength={80} />
          </label>
          <div className="acoes-form"><button className="secundario">Adicionar conteúdo</button></div>
        </form>
      </Secao>

      <Secao n={++n} titulo="Missões e selo" sub="Só contam treinos e semanas na meta. Quem completa tudo ganha o selo. Deixe vazio para tirar uma missão.">
        <form action={salvarMissoes} className="pilha">
          <input type="hidden" name="id" value={t.id} />
          <div className="campos">
            <label>
              Treinos na temporada
              <input name="missao_treinos" type="number" min={1} max={100} defaultValue={t.missao_treinos ?? ""} />
            </label>
            <label>
              Semanas batendo a meta
              <input name="missao_semanas" type="number" min={1} max={26} defaultValue={t.missao_semanas ?? ""} />
            </label>
          </div>
          <div className="acoes-form"><button>Salvar missões</button></div>
        </form>
      </Secao>

      {produtos.map((p, i) => {
        const r = resumos[i]!;
        const maior = Math.max(1, ...r.por_tamanho.map((z) => z.pre_saves));
        const tamanhos = [...p.produto_tamanho].sort((a, b) => a.ordem - b.ordem);
        const ids = (
          <>
            <input type="hidden" name="id" value={t.id} />
            <input type="hidden" name="produto" value={p.id} />
          </>
        );
        return (
          <div key={p.id}>
            <Secao n={++n} titulo={p.nome} sub="Foto, preço e quantas unidades existem, somando todas as lojas.">
              <div className="artes">
                <EnviarArte tipo="foto" id={p.id} pasta={t.id} atual={p.foto_path} />
              </div>
              <form action={salvarProduto} className="pilha">
                {ids}
                <div className="campos">
                  <label>
                    Nome
                    <input name="nome" defaultValue={p.nome} required minLength={3} maxLength={80} />
                  </label>
                  <label>
                    Preço cheio (R$)
                    <input name="preco" inputMode="decimal" placeholder="99,90" defaultValue={p.preco_centavos ? (p.preco_centavos / 100).toFixed(2).replace(".", ",") : ""} />
                  </label>
                  <label>
                    Limite por pessoa
                    <input name="limite" type="number" min={1} max={10} defaultValue={p.limite_por_pessoa} required />
                  </label>
                  <label>
                    Horas para retirar
                    <input name="horas" type="number" min={1} max={240} defaultValue={p.horas_reserva} required />
                  </label>
                </div>
                <label>
                  Descrição
                  <input name="descricao" defaultValue={p.descricao ?? ""} maxLength={500} />
                </label>
                <div className="campos">
                  {tamanhos.map((z) => (
                    <label key={z.tamanho}>
                      {z.tamanho === TAMANHO_UNICO ? "Unidades" : `Unidades ${z.tamanho}`}
                      <input type="hidden" name="tamanho" value={z.tamanho} />
                      <input name="quantidade" type="number" min={0} defaultValue={z.quantidade} required />
                    </label>
                  ))}
                  <label>
                    Novo tamanho (opcional)
                    <input name="novo_tamanho" maxLength={12} />
                  </label>
                </div>
                <div className="acoes-form"><button>Salvar produto</button></div>
              </form>
              {tamanhos.length > 1 && (
                <form action={removerTamanho} className="acoes-form">
                  {ids}
                  <select name="remover" aria-label="Tamanho para remover" defaultValue={tamanhos.at(-1)!.tamanho}>
                    {tamanhos.map((z) => <option key={z.tamanho}>{z.tamanho}</option>)}
                  </select>
                  <button className="secundario">Remover tamanho</button>
                </form>
              )}
              <form action={excluirProduto}>
                {ids}
                <button className="secundario">Remover este produto da temporada</button>
              </form>
            </Secao>

            <Secao n={++n} titulo="Quando abre para cada plano" sub="Defina o lançamento geral e quantos dias antes cada plano entra.">
              <form action={salvarAcessos} className="pilha">
                {ids}
                <div className="campos">
                  <label>
                    Lançamento geral (horário de Brasília)
                    <input name="abre_geral" type="datetime-local" defaultValue={paraCampo(p.abre_geral)} />
                  </label>
                  {[...planos].reverse().map((pl) => (
                    <label key={pl.id}>
                      {pl.nome}: dias antes
                      <input type="hidden" name="plano" value={pl.id} />
                      <input
                        name={`dias_${pl.id}`} type="number" min={0} max={60} required
                        defaultValue={p.acesso_antecipado.find((a) => a.plano_id === pl.id)?.dias_antes ?? 0}
                      />
                    </label>
                  ))}
                  <label>
                    Unidades para o antecipado (vazio: sem teto)
                    <input name="unidades" type="number" min={0} defaultValue={p.unidades_antecipadas ?? ""} />
                  </label>
                </div>
                <div className="acoes-form"><button>Salvar datas</button></div>
              </form>
            </Secao>

            <Secao n={++n} titulo="Pré-saves e reservas" sub="Só contagens, atualizadas ao abrir esta página.">
              <div className="indicadores">
                {([["Pré-saves", r.pre_saves], ["Reservas ativas", r.reservas_ativas], ["Retiradas", r.retiradas], ["Reservas vencidas", r.vencidas]] as const).map(([k, v]) => (
                  <div key={k} className="indicador estado-atual">
                    <span className="suave">{k}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {r.pre_saves > 0 && (
                <>
                  <strong>Pré-saves por tamanho</strong>
                  <div className="barras-tamanho">
                    {r.por_tamanho.map((z) => (
                      <div key={z.tamanho}>
                        <strong>{z.tamanho}</strong>
                        <span className="trilho"><span style={{ width: `${(z.pre_saves / maior) * 100}%` }} /></span>
                        <span>{z.pre_saves}</span>
                      </div>
                    ))}
                  </div>
                  <p style={{ margin: 0 }}>Por plano: {r.por_plano.map((x) => `${x.plano} ${x.pre_saves}`).join(", ")}.</p>
                </>
              )}
            </Secao>
          </div>
        );
      })}

      <Secao n={++n} titulo={produtos.length ? "Outro produto (opcional)" : "Produto da temporada (opcional)"} sub="Use só quando a campanha tiver algo à venda. Sem produto, a temporada funciona como evento.">
        <form action={criarProduto} className="pilha">
          <input type="hidden" name="id" value={t.id} />
          <div className="campos">
            <label>
              Nome do produto
              <input name="nome" required minLength={3} maxLength={80} />
            </label>
            <label>
              Tem tamanhos?
              <select name="tamanhos" defaultValue="nao">
                <option value="nao">Não</option>
                <option value="sim">Sim, PP a GG</option>
              </select>
            </label>
          </div>
          <div className="acoes-form"><button className="secundario">Adicionar produto</button></div>
        </form>
      </Secao>

      {!publicada && (
        <form action={excluirTemporada}>
          <input type="hidden" name="id" value={t.id} />
          <button className="secundario">Excluir este rascunho</button>
        </form>
      )}
    </main>
  );
}
