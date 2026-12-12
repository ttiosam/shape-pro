import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ListaAgenda, type EventoAgenda } from "@/components/ListaAgenda";
import { dataHoraBrasilia, diaBrasilia } from "@/lib/acompanhamento";
import { engajamento, planoAtivo, usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

async function registrarTeleconsulta(form: FormData) {
  "use server";
  const usuario = await usuarioAtual();
  const inicio = dataHoraBrasilia(String(form.get("data")), String(form.get("hora")));
  if (!inicio) redirect("/app/agenda?erro=Data ou hora inválida.");
  const { error } = await (await engajamento()).rpc("criar_evento", {
    p_tipo: "teleconsulta",
    p_aluno: usuario.id,
    p_inicio: inicio,
    p_link: String(form.get("link") ?? ""),
    p_clinica: String(form.get("clinica") ?? "") || null,
  });
  if (error) redirect(`/app/agenda?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/agenda");
  redirect("/app/agenda?ok=Teleconsulta registrada na sua agenda.");
}

async function cancelarTeleconsulta(form: FormData) {
  "use server";
  await (await engajamento()).rpc("alterar_evento", { p_id: String(form.get("id")), p_status: "cancelado" });
  revalidatePath("/app/agenda");
}

interface Clinica {
  id: string;
  nome: string;
  url_agendamento: string;
  instrucoes: string | null;
}

export default async function MinhaAgenda({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const eng = await engajamento();
  const plano = await planoAtivo();
  const [{ data: eventos }, { data: clinicas }] = await Promise.all([
    eng.rpc("agenda", {
      p_de: new Date(Date.now() - 30 * 86_400_000).toISOString(),
      p_ate: new Date(Date.now() + 120 * 86_400_000).toISOString(),
    }),
    plano?.inclui_teleconsulta ? eng.from("clinica_parceira").select("id, nome, url_agendamento, instrucoes").order("nome") : Promise.resolve({ data: [] }),
  ]);

  return (
    <main>
      <h1>Minha agenda</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      <ListaAgenda
        eventos={(eventos ?? []) as EventoAgenda[]}
        mostrar="profissional"
        acoes={(e) =>
          e.tipo === "teleconsulta" && e.status === "agendado" && e.id ? (
            <form action={cancelarTeleconsulta}>
              <input type="hidden" name="id" value={e.id} />
              <button className="secundario">Cancelar</button>
            </form>
          ) : null
        }
      />
      <p className="suave">Você recebe um lembrete um dia antes de cada compromisso.</p>

      <h2>Teleconsulta médica</h2>
      {!plano?.inclui_teleconsulta ? (
        <p className="suave">
          A teleconsulta com a clínica parceira faz parte do plano Performance. <Link href="/app">Ver meu plano</Link>
        </p>
      ) : (
        <>
          <p className="suave">
            A consulta é feita pela clínica parceira, na plataforma dela. O SHAPE PRO não guarda prontuário: aqui fica só a data e o link
            para você não esquecer.
          </p>
          {((clinicas ?? []) as Clinica[]).map((c) => (
            <section key={c.id} className="cartao" style={{ marginBottom: 12 }}>
              <h3 style={{ marginTop: 0 }}>{c.nome}</h3>
              {c.instrucoes && <p>{c.instrucoes}</p>}
              <a className="botao" href={c.url_agendamento} target="_blank" rel="noopener noreferrer">
                Agendar com a clínica
              </a>
            </section>
          ))}
          <form action={registrarTeleconsulta} className="cartao formulario" style={{ maxWidth: 560 }}>
            <h3 style={{ marginTop: 0 }}>Já agendou? Registre aqui</h3>
            {((clinicas ?? []) as Clinica[]).length > 1 && (
              <label>
                Clínica
                <select name="clinica">
                  {((clinicas ?? []) as Clinica[]).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {((clinicas ?? []) as Clinica[]).length === 1 && <input type="hidden" name="clinica" value={(clinicas as Clinica[])[0]!.id} />}
            <div className="linha">
              <label>
                Data
                <input type="date" name="data" required defaultValue={diaBrasilia(new Date())} />
              </label>
              <label>
                Hora
                <input type="time" name="hora" required />
              </label>
            </div>
            <label>
              Link da sala (enviado pela clínica)
              <input type="url" name="link" pattern="https://.*" placeholder="https://" />
            </label>
            <button>Salvar na agenda</button>
          </form>
        </>
      )}
    </main>
  );
}
