import { redirect } from "next/navigation";
import { FormAnamnese, type Pergunta } from "@/components/FormAnamnese";
import { saude, usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Anamnese {
  id: string;
  status: string;
  respostas: Record<string, string>;
  modelo: { nome: string; perguntas: Pergunta[] };
}

export default async function ResponderAnamnese({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const { id } = await params;
  const { erro } = await searchParams;
  await usuarioAtual();
  const { data, error } = await (await saude()).rpc("ler_anamnese", { p_envio: id });
  if (error || !data) redirect("/app/anamneses");
  const a = data as Anamnese;

  async function responder(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("responder_anamnese", {
      p_envio: id,
      p_respostas: JSON.parse(String(form.get("respostas") ?? "{}")),
      p_preparo_confirmado: form.get("preparo") === "on",
    });
    if (error) redirect(`/app/anamneses/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect("/app/anamneses?ok=1");
  }

  return (
    <main>
      <h1>{a.modelo.nome}</h1>
      <p className="suave">Suas respostas vão para o seu profissional e ficam na área protegida de dados de saúde.</p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {a.status === "revisada" ? (
        <p>Esta anamnese já foi revisada pelo profissional.</p>
      ) : (
        <FormAnamnese
          perguntas={a.modelo.perguntas}
          respostasIniciais={a.respostas}
          acao={responder}
          rotuloEnviar="Enviar respostas"
          mostrarPreparo
        />
      )}
    </main>
  );
}
