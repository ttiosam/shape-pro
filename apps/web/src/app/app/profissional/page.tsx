import { revalidatePath } from "next/cache";
import { core, usuarioAtual } from "@/lib/dados";
import { crefValido } from "@/lib/regras";

export const dynamic = "force-dynamic";

async function solicitar(form: FormData) {
  "use server";
  const u = await usuarioAtual();
  const cref = String(form.get("cref") ?? "").trim().toUpperCase();
  const uf = String(form.get("uf") ?? "").trim().toUpperCase();
  if (!crefValido(cref) || !/^[A-Z]{2}$/.test(uf)) return;
  await (await core()).from("profissional").insert({ usuario_id: u.id, cref, cref_uf: uf });
  revalidatePath("/app/profissional");
}

export default async function SolicitarProfissional() {
  const u = await usuarioAtual();
  const { data } = await (await core())
    .from("profissional")
    .select("cref, cref_uf, cref_status")
    .eq("usuario_id", u.id)
    .maybeSingle();

  return (
    <main>
      <h1>Cadastro de profissional</h1>
      {data ? (
        <p>
          CREF {data.cref}/{data.cref_uf}: <strong>{data.cref_status}</strong>.{" "}
          {data.cref_status === "pendente" &&
            "A SHAPE vai conferir o seu registro antes de liberar a prescrição."}
        </p>
      ) : (
        <form className="formulario" action={solicitar}>
          <p className="suave">
            Só profissionais com CREF ativo e conferido pela SHAPE podem avaliar alunos e
            prescrever treinos.
          </p>
          <label>
            Número do CREF
            <input name="cref" required placeholder="000000-G" pattern="[0-9]{1,6}-[GgPp]" />
          </label>
          <label>
            UF do CREF
            <input name="uf" required maxLength={2} placeholder="CE" pattern="[A-Za-z]{2}" />
          </label>
          <button type="submit">Enviar para conferência</button>
        </form>
      )}
    </main>
  );
}
