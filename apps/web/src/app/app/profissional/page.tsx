import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { core, usuarioAtual } from "@/lib/dados";
import { CONSELHOS, registroDoCadastro, registroValido } from "@/lib/regras";

export const dynamic = "force-dynamic";

async function solicitar(form: FormData) {
  "use server";
  const u = await usuarioAtual();
  const conselho = String(form.get("conselho") ?? "CREF");
  const cref = String(form.get("cref") ?? "").trim().toUpperCase();
  const uf = String(form.get("uf") ?? "").trim().toUpperCase();
  if (!(conselho in CONSELHOS) || !registroValido(conselho, cref) || !/^[A-Z]{2}$/.test(uf)) {
    redirect("/app/profissional?erro=" + encodeURIComponent("Confira o número do registro e a UF."));
  }
  const { error } = await (await core())
    .from("profissional")
    .insert({ usuario_id: u.id, conselho, cref, cref_uf: uf });
  if (error) redirect("/app/profissional?erro=" + encodeURIComponent("Não foi possível enviar. Esse registro já está cadastrado?"));
  revalidatePath("/app/profissional");
}

export default async function SolicitarProfissional({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const u = await usuarioAtual();
  const { data } = await (await core())
    .from("profissional")
    .select("conselho, cref, cref_uf, cref_status")
    .eq("usuario_id", u.id)
    .maybeSingle();

  return (
    <main>
      <h1>Cadastro de profissional</h1>
      {data ? (
        <p>
          {registroDoCadastro(data)}: <strong>{data.cref_status}</strong>.{" "}
          {data.cref_status === "pendente" && "O Meu Shape vai conferir o seu registro antes de liberar o acesso."}
        </p>
      ) : (
        <form className="formulario" action={solicitar}>
          <p className="suave">
            Profissionais com registro ativo e conferido pelo Meu Shape podem fazer avaliações físicas. Prescrever
            treino continua exclusivo de quem tem CREF.
          </p>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <label>
            Conselho
            <select name="conselho" defaultValue="CREF">
              {Object.entries(CONSELHOS).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Número do registro
            <input name="cref" required placeholder="CREF: 000000-G · demais: só números" maxLength={10} />
          </label>
          <label>
            UF do registro
            <input name="uf" required maxLength={2} placeholder="CE" pattern="[A-Za-z]{2}" />
          </label>
          <button type="submit">Enviar para conferência</button>
          <p className="suave">Não tem um desses registros? Fale com o administrador: ele pode liberar o seu acesso.</p>
        </form>
      )}
    </main>
  );
}
