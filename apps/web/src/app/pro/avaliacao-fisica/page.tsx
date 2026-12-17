import Link from "next/link";
import { redirect } from "next/navigation";
import { saude } from "@/lib/dados";
import { dataHoraBR } from "@/lib/avaliacao-fisica";

export const dynamic = "force-dynamic";

interface Aluno {
  aluno_id: string;
  nome: string;
  idade: number;
  consentimento_saude: boolean;
  ultima_avaliacao: string | null;
}
interface EmAndamento {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  realizada_em: string;
  atualizada_em: string;
}

/** Área "Avaliação Física": nova avaliação em etapas, continuar rascunhos e histórico por aluno. */
export default async function AvaliacaoFisica({ searchParams }: { searchParams: Promise<{ erro?: string; busca?: string }> }) {
  const { erro, busca } = await searchParams;
  const db = await saude();
  const [alunosR, andamentoR] = await Promise.all([db.rpc("meus_alunos"), db.rpc("avaliacoes_em_andamento")]);
  const termo = (busca ?? "").trim().toLowerCase();
  const alunos = ((alunosR.data ?? []) as Aluno[]).filter((a) => !termo || a.nome.toLowerCase().includes(termo));
  const andamento = (andamentoR.data ?? []) as EmAndamento[];

  async function nova(form: FormData) {
    "use server";
    const aluno = String(form.get("aluno") ?? "");
    const { data, error } = await (await saude()).rpc("criar_avaliacao", { p_aluno: aluno, p_bateria: null, p_origem: "presencial", p_anamnese_envio: null });
    if (error) redirect(`/pro/avaliacao-fisica?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/avaliacoes/${data}/etapas`);
  }

  return (
    <main>
      <h1>Avaliação física</h1>
      <p className="suave">
        Em 7 etapas: dados básicos, protocolo, dobras cutâneas, medidas, composição corporal, fotos e revisão. Tudo é salvo enquanto você digita, inclusive sem
        internet, e você pode parar e continuar depois.
      </p>
      {erro && (
        <p className="erro" role="alert">
          {erro === "avaliacao" ? "Avaliação não encontrada ou sem acesso." : erro}
        </p>
      )}

      {andamento.length > 0 && (
        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Continuar de onde parou</h2>
          <ul className="lista-agenda">
            {andamento.map((a) => (
              <li key={a.id}>
                <span>
                  <strong>{a.aluno_nome}</strong>
                  <br />
                  <span className="suave pequeno">
                    avaliação de {dataHoraBR(a.realizada_em)} · alterada em {dataHoraBR(a.atualizada_em)}
                  </span>
                </span>
                <Link className="botao" href={`/pro/avaliacoes/${a.id}/etapas`}>
                  Continuar
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cartao">
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Alunos</h2>
          <form className="linha" role="search">
            <input name="busca" defaultValue={busca ?? ""} placeholder="Buscar aluno" aria-label="Buscar aluno" />
            <button className="secundario">Buscar</button>
          </form>
        </div>
        {alunosR.error && <p className="erro">{alunosR.error.message}</p>}
        {alunos.length === 0 && <p className="suave">Nenhum aluno vinculado{termo ? " com esse nome" : ""}.</p>}
        <ul className="lista-agenda">
          {alunos.map((a) => (
            <li key={a.aluno_id}>
              <span>
                <Link href={`/pro/alunos/${a.aluno_id}`}>
                  <strong>{a.nome}</strong>
                </Link>
                <br />
                <span className="suave pequeno">
                  {a.idade} anos · {a.ultima_avaliacao ? `última avaliação em ${new Date(a.ultima_avaliacao).toLocaleDateString("pt-BR")}` : "sem avaliação"}
                </span>
              </span>
              {a.consentimento_saude ? (
                <span className="linha">
                  {a.ultima_avaliacao && (
                    <Link className="botao secundario" href={`/pro/alunos/${a.aluno_id}/comparar`}>
                      Histórico e comparação
                    </Link>
                  )}
                  <form action={nova}>
                    <input type="hidden" name="aluno" value={a.aluno_id} />
                    <button>Nova avaliação</button>
                  </form>
                </span>
              ) : (
                <span className="aviso pequeno">Sem autorização de dados de saúde</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
