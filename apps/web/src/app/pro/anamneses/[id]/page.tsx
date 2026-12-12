import { redirect } from "next/navigation";
import { FormAnamnese, type Pergunta } from "@/components/FormAnamnese";
import { saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Anamnese {
  aluno_id: string;
  status: string;
  respostas: Record<string, string>;
  parq_algum_sim: boolean | null;
  preparo_confirmado: boolean;
  modelo: { nome: string; perguntas: Pergunta[] };
}

export default async function RevisarAnamnese({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const { id } = await params;
  const { erro } = await searchParams;
  const { data, error } = await (await saude()).rpc("ler_anamnese", { p_envio: id });
  if (error || !data) redirect("/pro");
  const a = data as Anamnese;

  async function revisar(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("revisar_anamnese", {
      p_envio: id,
      p_respostas: JSON.parse(String(form.get("respostas") ?? "{}")),
    });
    if (error) redirect(`/pro/anamneses/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/alunos/${a.aluno_id}?ok=Anamnese revisada.`);
  }

  return (
    <main>
      <h1>Revisar: {a.modelo.nome}</h1>
      <p className="suave">
        Status: {a.status} · orientações de preparo {a.preparo_confirmado ? "confirmadas" : "não confirmadas"}
      </p>
      {a.parq_algum_sim && (
        <p className="aviso">
          PAR-Q com &quot;sim&quot;: liberação médica pendente para testes de esforço.
        </p>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <FormAnamnese
        perguntas={a.modelo.perguntas}
        respostasIniciais={a.respostas}
        acao={revisar}
        rotuloEnviar="Salvar revisão"
        mostrarPreparo={false}
      />
    </main>
  );
}
