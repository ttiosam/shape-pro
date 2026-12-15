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

interface Denuncia {
  id: string;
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
    eng.from("comunidade").select("id, nome, sigla, fechada, ativa").order("nome"),
    eng
      .from("denuncia")
      .select("id, motivo, detalhe, criada_em, post:post_id(texto, conquista), comentario:comentario_id(texto)")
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
              <td>{d.comentario?.texto ?? d.post?.texto ?? d.post?.conquista?.titulo ?? ""}</td>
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
        <button type="submit">Criar</button>
      </form>

      <h2>Comunidades</h2>
      <table>
        <thead><tr><th>Nome</th><th>Tipo</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          {((comunidades ?? []) as { id: string; nome: string; sigla: string; fechada: boolean; ativa: boolean }[]).map((c) => (
            <tr key={c.id}>
              <td>{c.sigla} · {c.nome}</td>
              <td>{c.fechada ? "Fechada" : "Aberta"}</td>
              <td>{c.ativa ? "Ativa" : "Arquivada"}</td>
              <td>
                <form action={alternar}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="ativa" value={c.ativa ? "1" : "0"} />
                  <button type="submit" className="secundario">{c.ativa ? "Arquivar" : "Reativar"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
