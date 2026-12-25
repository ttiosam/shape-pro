import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import CodigoQR from "@/components/CodigoQR";
import { ArtePadrao } from "@/components/Temporada";
import { core, exigirPapel, loja, planoAtivo, usuarioAtual } from "@/lib/dados";
import { reais } from "@/lib/pagamentos/gateway";
import { diaEHora, diaPorExtenso, semTamanhos, urlTemporada, type Temporada } from "@/lib/temporadas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Produto da temporada" };

/** Volta para o produto do próprio formulário com a mensagem. */
function voltar(f: FormData, chave: "ok" | "erro", texto: string): never {
  const q = new URLSearchParams({ t: String(f.get("temporada")), [chave]: texto });
  revalidatePath("/app");
  redirect(`/app/temporada/produto/${encodeURIComponent(String(f.get("produto")))}?${q}`);
}

async function preSalvar(f: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await loja()).rpc("fazer_pre_save", { p_produto: String(f.get("produto")), p_tamanho: String(f.get("tamanho") ?? "") });
  if (error) voltar(f, "erro", error.message);
  voltar(f, "ok", "Pré-save feito. A gente avisa quando abrir para você.");
}

async function cancelarPreSave(f: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await loja()).rpc("cancelar_pre_save", { p_produto: String(f.get("produto")) });
  if (error) voltar(f, "erro", error.message);
  voltar(f, "ok", "Pré-save cancelado.");
}

async function reservar(f: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await loja()).rpc("reservar", {
    p_produto: String(f.get("produto")),
    p_tamanho: String(f.get("tamanho") ?? ""),
    p_loja: String(f.get("loja")),
  });
  if (error) voltar(f, "erro", error.message);
  voltar(f, "ok", "Reserva feita. Mostre o QR no caixa para retirar e pagar.");
}

async function cancelarReserva(f: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await loja()).rpc("cancelar_reserva", { p_reserva: String(f.get("reserva")) });
  if (error) voltar(f, "erro", error.message);
  voltar(f, "ok", "Reserva cancelada.");
}

export default async function Produto({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string; ok?: string; erro?: string }>;
}) {
  const [{ id }, { t: tid, ok, erro }] = await Promise.all([params, searchParams]);
  const usuario = await usuarioAtual();
  const db = await core();
  const [{ data }, plano, { data: lojas }, { data: eu }] = await Promise.all([
    (await loja()).rpc("ver_temporada", { p_temporada: tid ?? null }),
    planoAtivo(),
    db.from("loja").select("id, nome, cidade").eq("ativa", true).order("nome"),
    db.from("usuario").select("loja_referencia_id").eq("id", usuario.id).single(),
  ]);
  const t = data as Temporada | null;
  const p = t?.produtos.find((x) => x.id === id);
  if (!t || !p)
    return (
      <main className="temporada">
        <Link href="/app/temporada" className="voltar">← Temporada</Link>
        <p>Este produto não está mais no ar.</p>
      </main>
    );
  const foto = urlTemporada(p.foto_path);
  const lista = (lojas ?? []) as { id: string; nome: string; cidade: string | null }[];
  const encerrada = t.hoje > t.fim;
  const aberto = p.aberto && !!p.preco_centavos && !encerrada;
  const unico = semTamanhos(p);
  const tem = p.tamanhos.some((z) => z.tem);
  const desconto = Number(plano?.desconto_membro_pct ?? 0);
  const cliente = usuario.papel === "cliente";
  const preferido = p.tamanhos.find((z) => z.tamanho === p.pre_save && (!aberto || z.tem));
  const ocultos = (
    <>
      <input type="hidden" name="produto" value={p.id} />
      <input type="hidden" name="temporada" value={t.id} />
    </>
  );

  return (
    <main className="temporada">
      <Link href={`/app/temporada?t=${t.id}`} className="voltar">← Temporada {t.nome}</Link>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}

      {p.reservas.map((r) => (
        <section key={r.id} className="cartao">
          <h2 style={{ marginTop: 0 }}>Sua reserva{unico ? "" : `, tamanho ${r.tamanho}`}</h2>
          <p>
            Retire e pague em <strong>{r.loja}</strong> até <strong>{diaEHora(r.valida_ate)}</strong>. Depois disso o produto volta para a venda.
          </p>
          <CodigoQR codigo={r.codigo} rotulo="Reserva" />
          <form action={cancelarReserva}>
            {ocultos}
            <input type="hidden" name="reserva" value={r.id} />
            <button className="secundario">Cancelar reserva</button>
          </form>
        </section>
      ))}

      <div className="foto-produto">
        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={foto} alt={p.nome} width={1080} height={1080} />
        ) : (
          <ArtePadrao nome={t.nome} numero={t.numero} />
        )}
      </div>
      <div>
        <h1>{p.nome}</h1>
        {p.descricao && <p className="suave" style={{ margin: 0 }}>{p.descricao}</p>}
        <p style={{ margin: "8px 0 0" }}>
          {p.preco_centavos ? (
            <>
              <strong className="preco">{reais(p.preco_centavos)}</strong>
              {desconto > 0 && <span className="suave"> · {reais(Math.round((p.preco_centavos * (100 - desconto)) / 100))} com seu preço de membro</span>}
            </>
          ) : (
            <span className="suave">Preço em breve</span>
          )}
        </p>
      </div>

      {!cliente && <p className="aviso">Prévia: só clientes fazem pré-save e reserva.</p>}
      {encerrada ? (
        <p>A temporada terminou.</p>
      ) : !p.pode_reservar_mais ? (
        p.retiradas > 0 && p.reservas.length === 0 && <p className="aviso-ok">Você já retirou o seu. Boa temporada!</p>
      ) : (
        <form action={aberto ? reservar : preSalvar} className="pilha">
          {ocultos}
          {unico && <input type="hidden" name="tamanho" value={p.tamanhos[0]!.tamanho} />}
          {!unico && <fieldset className="tamanhos">
            <legend>Seu tamanho</legend>
            {p.tamanhos.map((z) => (
              <label key={z.tamanho}>
                <input
                  type="radio" name="tamanho" value={z.tamanho} required
                  defaultChecked={z.tamanho === preferido?.tamanho} disabled={!cliente || (aberto && !z.tem)}
                />
                <span>{z.tamanho}</span>
              </label>
            ))}
          </fieldset>}
          {aberto ? (
            tem ? (
              <>
                <label>
                  Loja da retirada
                  <select name="loja" required defaultValue={(eu as { loja_referencia_id: string | null } | null)?.loja_referencia_id ?? (lista.length === 1 ? lista[0]!.id : "")}>
                    <option value="" disabled>Escolha uma loja</option>
                    {lista.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nome}{l.cidade ? `, ${l.cidade}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={!cliente}>Reservar</button>
                <p className="suave pequeno" style={{ margin: 0 }}>Você paga na loja, em até {p.horas_reserva} horas.{unico ? "" : " Tamanho apagado está esgotado."}</p>
              </>
            ) : (
              <p className="aviso">Tudo reservado no momento. Se alguém não retirar, volta para cá.</p>
            )
          ) : (
            <>
              <div className="cartao">
                <span className="suave">{plano ? `Seu plano: ${plano.plano_nome}` : "Sem plano ativo"}</span>
                <strong className="titulo-cartao">{p.abre_para_mim ? `Abre para você em ${diaPorExtenso(p.abre_para_mim)}` : "Data de abertura em breve"}</strong>
              </div>
              {!(unico && p.pre_save) && <button disabled={!cliente}>{p.pre_save ? "Trocar tamanho do pré-save" : "Fazer pré-save"}</button>}
              <p className="suave pequeno" style={{ margin: 0 }}>
                Sem pagamento agora. O pré-save {unico ? "" : "guarda seu tamanho e "}liga o aviso de abertura, mas não separa o produto.
              </p>
            </>
          )}
        </form>
      )}
      {p.pre_save && !aberto && !encerrada && (
        <div className="linha">
          <Link className="botao" href={`/app/comunidade/stories?presave=${p.id}&t=${t.id}`}>Compartilhar nos Stories</Link>
          <form action={cancelarPreSave}>
            {ocultos}
            <button className="secundario">Cancelar pré-save</button>
          </form>
        </div>
      )}
    </main>
  );
}
