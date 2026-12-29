import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ListaAgenda, type EventoAgenda } from "@/components/ListaAgenda";
import { dataHoraBrasilia, diaBrasilia } from "@/lib/acompanhamento";
import { engajamento, saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

async function criar(form: FormData) {
  "use server";
  const inicio = dataHoraBrasilia(String(form.get("data")), String(form.get("hora")));
  const minutos = Number(form.get("duracao") || 0);
  if (!inicio) redirect("/pro/agenda?erro=Data ou hora inválida.");
  const { error } = await (await engajamento()).rpc("criar_evento", {
    p_tipo: String(form.get("tipo")),
    p_aluno: String(form.get("aluno")),
    p_inicio: inicio,
    p_fim: minutos > 0 ? new Date(new Date(inicio).getTime() + minutos * 60_000).toISOString() : null,
    p_local: String(form.get("local") ?? ""),
    p_observacoes: String(form.get("observacoes") ?? ""),
  });
  if (error) redirect(`/pro/agenda?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/pro/agenda");
  redirect("/pro/agenda?ok=Agendado. O aluno foi avisado.");
}

async function alterar(form: FormData) {
  "use server";
  const status = String(form.get("status"));
  if (!["realizado", "faltou", "cancelado"].includes(status)) redirect("/pro/agenda?erro=Não foi possível registrar. Tente de novo.");
  const { error } = await (await engajamento()).rpc("alterar_evento", {
    p_id: String(form.get("evento")),
    p_status: status,
  });
  if (error) redirect(`/pro/agenda?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/pro/agenda");
}

export default async function AgendaProfissional({
  searchParams,
}: {
  searchParams: Promise<{ aluno?: string; tipo?: string; data?: string; erro?: string; ok?: string }>;
}) {
  const q = await searchParams;
  const de = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const ate = new Date(Date.now() + 45 * 86_400_000).toISOString();
  const [{ data: eventos }, { data: alunos }] = await Promise.all([
    (await engajamento()).rpc("agenda", { p_de: de, p_ate: ate }),
    (await saude()).rpc("meus_alunos"),
  ]);
  const lista = (alunos ?? []) as { aluno_id: string; nome: string }[];

  return (
    <main>
      <h1>Agenda</h1>
      {q.erro && <p className="erro" role="alert">{q.erro}</p>}
      {q.ok && <p className="aviso">{q.ok}</p>}

      <form action={criar} className="cartao formulario" style={{ maxWidth: 720, marginBottom: 24 }}>
        <h2 style={{ marginTop: 0 }}>Novo agendamento</h2>
        <div className="linha">
          <label>
            Aluno
            <select name="aluno" defaultValue={q.aluno ?? ""} required>
              <option value="" disabled>
                Escolha
              </option>
              {lista.map((a) => (
                <option key={a.aluno_id} value={a.aluno_id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tipo
            <select name="tipo" defaultValue={q.tipo ?? "atendimento"}>
              <option value="avaliacao">Avaliação física</option>
              <option value="reavaliacao">Reavaliação</option>
              <option value="atendimento">Atendimento</option>
            </select>
          </label>
        </div>
        <div className="linha">
          <label>
            Data
            <input type="date" name="data" required defaultValue={q.data ?? diaBrasilia(new Date())} />
          </label>
          <label>
            Hora
            <input type="time" name="hora" required defaultValue="09:00" />
          </label>
          <label>
            Duração (min)
            <input type="number" name="duracao" min={0} max={480} step={15} defaultValue={60} />
          </label>
        </div>
        <label>
          Local
          <input name="local" maxLength={200} placeholder="ex.: Loja Centro" />
        </label>
        <label>
          Observações
          <input name="observacoes" maxLength={1000} />
        </label>
        <button>Agendar e avisar o aluno</button>
      </form>

      <ListaAgenda
        eventos={(eventos ?? []) as EventoAgenda[]}
        mostrar="aluno"
        acoes={(e) =>
          e.previsto ? (
            <a className="botao secundario" href={`/pro/agenda?aluno=${e.aluno_id}&tipo=reavaliacao&data=${diaBrasilia(e.inicio)}`}>
              Marcar horário
            </a>
          ) : e.status === "agendado" ? (
            <form action={alterar} className="linha">
              {/* Nunca name="id" aqui: o React perderia o valor do botão clicado. */}
              <input type="hidden" name="evento" value={e.id!} />
              <button name="status" value="realizado" className="secundario">
                Realizado
              </button>
              <button name="status" value="faltou" className="secundario">
                Faltou
              </button>
              <button name="status" value="cancelado" className="secundario">
                Cancelar
              </button>
            </form>
          ) : null
        }
      />
    </main>
  );
}
