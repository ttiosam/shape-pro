import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { engajamento, exigirPapel } from "@/lib/dados";
import { MOTIVOS_DENUNCIA } from "@/lib/comunidade";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comunidades" };

const voltar = (q: string): never => redirect(`/admin/comunidades?${q}`);

async function criar(form: FormData) {
  "use server";
  const eu = await exigirPapel("admin");
  const nome = String(form.get("nome") ?? "").trim();
  const sigla = (String(form.get("sigla") ?? "").trim() || nome.slice(0, 2)).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  const { error } = await (await engajamento()).from("comunidade").insert({
    nome,
    sigla: sigla || "MS",
    descricao: String(form.get("descricao") ?? "").trim() || null,
    cor: String(form.get("cor") ?? "azul"),
    fechada: form.get("fechada") === "on",
    antes_depois: form.get("antes_depois") === "on",
    criada_por: eu.id,
  });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/comunidades");
  voltar(`ok=${encodeURIComponent(`Comunidade ${nome} criada.`)}`);
}

async function alternar(form: FormData) {
  "use server";
  await exigirPapel("admin");
  await (await engajamento()).from("comunidade").update({ ativa: form.get("ativa") !== "1" }).eq("id", String(form.get("id")));
  revalidatePath("/admin/comunidades");
}

async function alternarAntesDepois(form: FormData) {
  "use server";
  await exigirPapel("admin");
  const ligar = form.get("ligar") === "1";
  const { data, error } = await (await engajamento())
    .from("comunidade").update({ antes_depois: ligar }).eq("id", String(form.get("id"))).select("nome").single();
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/comunidades");
  voltar(`ok=${encodeURIComponent(`Antes e depois ${ligar ? "ligado" : "desligado"} em ${data?.nome}.`)}`);
}

async function resolver(form: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await engajamento()).rpc("resolver_denuncia", {
    p_denuncia: String(form.get("denuncia")),
    p_remover: form.get("remover") === "1",
  });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/comunidades");
}

interface Comunidade {
  id: string;
  nome: string;
  sigla: string;
  fechada: boolean;
  ativa: boolean;
  antes_depois: boolean;
}

interface Denuncia {
  id: string;
  post_id: string | null;
  motivo: string;
  detalhe: string | null;
  criada_em: string;
  post: { texto: string | null; conquista: { titulo: string } | null } | null;
  comentario: { texto: string } | null;
}

export default async function AdminComunidades({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const eng = await engajamento();
  const [{ data: comunidades }, { data: denuncias }] = await Promise.all([
    eng.from("comunidade").select("id, nome, sigla, fechada, ativa, antes_depois").order("nome"),
    eng
      .from("denuncia")
      .select("id, post_id, motivo, detalhe, criada_em, post:post_id(texto, conquista), comentario:comentario_id(texto)")
      .eq("status", "aberta")
      .order("criada_em"),
  ]);

  return (
    <main>
      <h1>Comunidades</h1>
      {erro && <p className="erro">{erro}</p>}
      {ok && <p className="aviso-ok">{ok}</p>}

      <h2>Denúncias abertas</h2>
      {(denuncias ?? []).length === 0 && <p className="suave">Nenhuma denúncia aberta.</p>}
      <table className="stack">
        <tbody>
          {((denuncias ?? []) as unknown as Denuncia[]).map((d) => (
            <tr key={d.id}>
              <td>{MOTIVOS_DENUNCIA[d.motivo] ?? d.motivo}{d.detalhe ? `: ${d.detalhe}` : ""}</td>
              <td>{d.comentario?.texto ?? d.post?.texto ?? d.post?.conquista?.titulo ?? ""}
                {d.post_id && <> <Link href={`/app/comunidade/post/${d.post_id}`}>Ver post</Link></>}
              </td>
              <td>
                <form action={resolver} className="linha">
                  <input type="hidden" name="denuncia" value={d.id} />
                  <button type="submit" name="remover" value="1">Remover</button>
                  <button type="submit" name="remover" value="0" className="secundario">Manter</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="suave">Com 3 denúncias o conteúdo some do feed até você decidir.</p>

      <h2>Criar comunidade</h2>
      <form action={criar} className="formulario">
        <label>Nome<input name="nome" required minLength={3} maxLength={60} placeholder="Corrida no Parque" /></label>
        <label>Sigla (até 3 letras)<input name="sigla" maxLength={3} placeholder="CP" /></label>
        <label>Descrição<textarea name="descricao" maxLength={500} rows={2} /></label>
        <label>
          Cor
          <select name="cor" defaultValue="azul">
            <option value="azul">Azul</option>
            <option value="claro">Azul claro</option>
            <option value="branco">Branco</option>
            <option value="marinho">Marinho</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" name="fechada" /><span>Grupo fechado (entrada aprovada por moderador)</span></label>
        <label className="check">
          <input type="checkbox" name="antes_depois" />
          <span>Antes e depois: membros podem criar e publicar a imagem com a nossa marca</span>
        </label>
        <button type="submit">Criar</button>
      </form>

      <h2>Suas comunidades</h2>
      <p className="suave">Ligue o antes e depois só onde fizer sentido. Ao desligar, ninguém publica novos, e os que já estão no feed continuam lá.</p>
      <div className="lista-comunidades">
        {((comunidades ?? []) as Comunidade[]).map((c) => (
          <section key={c.id} className="cartao pilha">
            <div className="linha">
              <strong className="titulo-cartao">{c.nome}</strong>
              <span className="etiqueta">{c.fechada ? "Fechada" : "Aberta"}</span>
              <span className={`etiqueta ${c.ativa ? "ok" : ""}`}>{c.ativa ? "Ativa" : "Arquivada"}</span>
            </div>
            <form action={alternarAntesDepois} className="linha" style={{ justifyContent: "space-between" }}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="ligar" value={c.antes_depois ? "0" : "1"} />
              <span>
                Antes e depois: <strong>{c.antes_depois ? "ligado" : "desligado"}</strong>
              </span>
              <button type="submit" className={c.antes_depois ? "secundario" : undefined} aria-label={`${c.antes_depois ? "Desligar" : "Ligar"} antes e depois em ${c.nome}`}>
                {c.antes_depois ? "Desligar" : "Ligar"}
              </button>
            </form>
            <div className="acoes-form">
              {c.ativa && <Link href={`/app/comunidade/${c.id}`} className="botao secundario">Abrir</Link>}
              <form action={alternar}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="ativa" value={c.ativa ? "1" : "0"} />
                <button type="submit" className="secundario">{c.ativa ? "Arquivar" : "Reativar"}</button>
              </form>
            </div>
          </section>
        ))}
        {(comunidades ?? []).length === 0 && <p className="suave">Nenhuma comunidade criada ainda.</p>}
      </div>
    </main>
  );
}
