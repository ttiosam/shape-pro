import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { engajamento, exigirPapel } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Config {
  janela_dias: number;
  meta_semanal: number;
  fator_oscilando: number;
  dias_risco: number;
  dias_abandono: number;
  dores_risco: number;
  dias_recuperado: number;
}

const CAMPOS: { nome: keyof Config; rotulo: string; passo?: number }[] = [
  { nome: "janela_dias", rotulo: "Janela de análise (dias)" },
  { nome: "meta_semanal", rotulo: "Meta de treinos por semana" },
  { nome: "fator_oscilando", rotulo: "Oscilando abaixo de (fração da meta)", passo: 0.01 },
  { nome: "dias_risco", rotulo: "Em risco a partir de (dias sem treinar)" },
  { nome: "dias_abandono", rotulo: "Abandono a partir de (dias sem treinar)" },
  { nome: "dores_risco", rotulo: "Em risco com feedbacks de dor na janela" },
  { nome: "dias_recuperado", rotulo: "Fica como recuperado por (dias)" },
];

async function salvarConfig(form: FormData) {
  "use server";
  const u = await exigirPapel("admin");
  const valores = Object.fromEntries(CAMPOS.map((c) => [c.nome, Number(String(form.get(c.nome)).replace(",", "."))]));
  const { error } = await (await engajamento())
    .from("config_retencao")
    .update({ ...valores, atualizado_em: new Date().toISOString(), atualizado_por: u.id })
    .eq("id", 1);
  if (error) redirect(`/admin/acompanhamento?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/acompanhamento");
  redirect("/admin/acompanhamento?ok=Critérios salvos. Valem no próximo cálculo.");
}

async function salvarClinica(form: FormData) {
  "use server";
  await exigirPapel("admin");
  const dados = {
    nome: String(form.get("nome") ?? "").trim(),
    url_agendamento: String(form.get("url") ?? "").trim(),
    instrucoes: String(form.get("instrucoes") ?? "").trim() || null,
    ativa: form.get("ativa") === "on",
  };
  const id = String(form.get("id") ?? "");
  const eng = await engajamento();
  const { error } = id ? await eng.from("clinica_parceira").update(dados).eq("id", id) : await eng.from("clinica_parceira").insert(dados);
  if (error) redirect(`/admin/acompanhamento?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/acompanhamento");
  redirect("/admin/acompanhamento?ok=Clínica salva.");
}

export default async function Acompanhamento({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const eng = await engajamento();
  const [{ data: config }, { data: clinicas }] = await Promise.all([
    eng.from("config_retencao").select("*").eq("id", 1).single(),
    eng.from("clinica_parceira").select("*").order("nome"),
  ]);
  const c = config as Config | null;
  return (
    <main>
      <h1>Acompanhamento</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}

      <h2>Critérios do painel de retenção</h2>
      <p className="suave">
        Abandono e Em risco olham os dias sem treinar (e os feedbacks com dor); Oscilando compara os treinos da janela com a meta; quem sai de
        Em risco ou Abandono aparece como Recuperado por alguns dias.
      </p>
      {c && (
        <form action={salvarConfig} className="cartao formulario" style={{ maxWidth: 560 }}>
          {CAMPOS.map((f) => (
            <label key={f.nome}>
              {f.rotulo}
              <input name={f.nome} type="number" step={f.passo ?? 1} defaultValue={c[f.nome]} required />
            </label>
          ))}
          <button>Salvar critérios</button>
        </form>
      )}

      <h2>Clínicas parceiras (teleconsulta)</h2>
      <p className="suave">O app só mostra o link de agendamento da clínica. A consulta e o prontuário ficam com a clínica.</p>
      <div className="grade">
        {[...((clinicas ?? []) as { id: string; nome: string; url_agendamento: string; instrucoes: string | null; ativa: boolean }[]), null].map((k) => (
          <form key={k?.id ?? "nova"} action={salvarClinica} className="cartao formulario">
            {k && <input type="hidden" name="id" value={k.id} />}
            <h3 style={{ marginTop: 0 }}>{k ? k.nome : "Nova clínica"}</h3>
            <label>
              Nome
              <input name="nome" defaultValue={k?.nome} required minLength={3} />
            </label>
            <label>
              Link de agendamento
              <input name="url" type="url" pattern="https://.*" defaultValue={k?.url_agendamento} required />
            </label>
            <label>
              Instruções para o aluno
              <textarea name="instrucoes" defaultValue={k?.instrucoes ?? ""} rows={3} />
            </label>
            <label className="linha">
              <input type="checkbox" name="ativa" defaultChecked={k?.ativa ?? true} /> Ativa
            </label>
            <button>{k ? "Salvar" : "Adicionar"}</button>
          </form>
        ))}
      </div>
    </main>
  );
}
