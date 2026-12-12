import { STATUS_EVENTO, TIPOS_EVENTO, agruparPorDia, horaBrasilia, rotuloDia } from "@/lib/acompanhamento";

export interface EventoAgenda {
  id: string | null;
  tipo: string;
  aluno_id: string;
  aluno_nome: string;
  profissional_nome: string | null;
  titulo: string | null;
  inicio: string;
  fim: string | null;
  local: string | null;
  link: string | null;
  status: string;
  observacoes: string | null;
  previsto: boolean;
}

/** Agenda agrupada por dia. `acoes` desenha os botões de cada evento. */
export function ListaAgenda({
  eventos,
  mostrar,
  acoes,
}: {
  eventos: EventoAgenda[];
  mostrar: "aluno" | "profissional";
  acoes?: (e: EventoAgenda) => React.ReactNode;
}) {
  if (eventos.length === 0) return <p className="suave">Nada na agenda neste período.</p>;
  return (
    <>
      {agruparPorDia(eventos).map((g) => (
        <section key={g.dia} style={{ marginBottom: 16 }}>
          <h3 style={{ textTransform: "capitalize" }}>{rotuloDia(g.dia)}</h3>
          <ul className="lista-agenda">
            {g.eventos.map((e) => (
              <li key={e.id ?? `${e.aluno_id}-${e.inicio}`} className={e.status === "cancelado" ? "suave" : undefined}>
                <div>
                  <strong>{e.previsto ? "a agendar" : horaBrasilia(e.inicio)}</strong> · {TIPOS_EVENTO[e.tipo] ?? e.tipo}
                  {e.titulo && ` · ${e.titulo}`}
                  {mostrar === "aluno" ? ` · ${e.aluno_nome}` : e.profissional_nome ? ` · com ${e.profissional_nome}` : ""}
                  {e.status !== "agendado" && <span className="etiqueta"> {STATUS_EVENTO[e.status] ?? e.status}</span>}
                  {e.local && <div className="suave">{e.local}</div>}
                  {e.link && e.status === "agendado" && (
                    <div>
                      <a href={e.link} target="_blank" rel="noopener noreferrer">
                        Entrar na sala
                      </a>
                    </div>
                  )}
                  {e.observacoes && <div className="suave">{e.observacoes}</div>}
                </div>
                {acoes && <div className="linha">{acoes(e)}</div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
