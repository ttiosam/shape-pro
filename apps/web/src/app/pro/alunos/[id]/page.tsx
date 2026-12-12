import Link from "next/link";
import { redirect } from "next/navigation";
import { saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Aluno {
  aluno_id: string;
  nome: string;
  idade: number;
  sexo: string;
  consentimento_saude: boolean;
}
interface Avaliacao {
  id: string;
  status: string;
  origem: string;
  bateria_codigo: string | null;
  versao: number;
  criada_em: string;
  assinada_em: string | null;
}
interface Envio {
  id: string;
  modelo_nome: string;
  status: string;
  parq_algum_sim: boolean | null;
  enviada_em: string;
}

const TIPOS = [
  { bloco: 1, nome: "Anamnese" },
  { bloco: 2, nome: "Morfológica" },
  { bloco: 5, nome: "Postural" },
  { bloco: 6, nome: "Neuromotora" },
];

export default async function Aluno({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { erro, ok } = await searchParams;
  const db = await saude();
  const { data: alunos } = await db.rpc("meus_alunos");
  const aluno = ((alunos ?? []) as Aluno[]).find((a) => a.aluno_id === id);
  if (!aluno) redirect("/pro");

  const [avaliacoes, envios, modelos, baterias] = await Promise.all([
    aluno.consentimento_saude ? db.rpc("listar_avaliacoes", { p_aluno: id }) : Promise.resolve({ data: [] }),
    aluno.consentimento_saude ? db.rpc("listar_anamneses", { p_aluno: id }) : Promise.resolve({ data: [] }),
    db.from("anamnese_modelo").select("id, nome, tipo").eq("arquivado", false).order("nome"),
    db.from("bateria").select("codigo, nome").eq("ativa", true).order("nome"),
  ]);
  const ultimoEnvio = ((envios.data ?? []) as Envio[]).find((e) => e.status !== "enviada");

  async function enviarAnamnese(form: FormData) {
    "use server";
    const { error } = await (await saude()).rpc("enviar_anamnese", { p_aluno: id, p_modelo: String(form.get("modelo")) });
    redirect(`/pro/alunos/${id}?${error ? `erro=${encodeURIComponent(error.message)}` : "ok=Anamnese enviada ao aluno."}`);
  }

  async function novaAvaliacao(form: FormData) {
    "use server";
    const bateria = String(form.get("bateria") ?? "") || null;
    const envio = String(form.get("envio") ?? "") || null;
    const bloco = String(form.get("bloco") ?? "1");
    const { data, error } = await (await saude()).rpc("criar_avaliacao", {
      p_aluno: id,
      p_bateria: bateria,
      p_origem: "presencial",
      p_anamnese_envio: envio,
    });
    if (error) redirect(`/pro/alunos/${id}?erro=${encodeURIComponent(error.message)}`);
    redirect(`/pro/avaliacoes/${data}?bloco=${bloco}`);
  }

  return (
    <main>
      <h1>{aluno.nome}</h1>
      <p className="suave">
        {aluno.idade} anos · {aluno.sexo}
      </p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      {!aluno.consentimento_saude ? (
        <p className="aviso">
          Este aluno não autorizou o tratamento de dados de saúde. Sem isso não é possível avaliar nem prescrever.
        </p>
      ) : (
        <>
          <h2>Avaliar</h2>
          <form action={novaAvaliacao} className="cartao formulario" style={{ maxWidth: 720 }}>
            <label>
              Bateria
              <select name="bateria" defaultValue="">
                <option value="">Sem bateria (escolher testes na sessão)</option>
                {((baterias.data ?? []) as { codigo: string; nome: string }[]).map((b) => (
                  <option key={b.codigo} value={b.codigo}>
                    {b.nome}
                  </option>
                ))}
              </select>
            </label>
            {ultimoEnvio && (
              <label>
                Usar a anamnese respondida
                <select name="envio" defaultValue={ultimoEnvio.id}>
                  <option value="">Nenhuma</option>
                  {((envios.data ?? []) as Envio[])
                    .filter((e) => e.status !== "enviada")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.modelo_nome} · {new Date(e.enviada_em).toLocaleDateString("pt-BR")}
                        {e.parq_algum_sim ? " · PAR-Q com sim" : ""}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="linha">
              <button name="bloco" value="1">Sessão completa</button>
              {TIPOS.map((t) => (
                <button key={t.nome} name="bloco" value={String(t.bloco)} className="secundario">
                  {t.nome}
                </button>
              ))}
            </div>
          </form>

          <h2>Anamneses</h2>
          <form action={enviarAnamnese} className="linha">
            <select name="modelo" aria-label="Modelo de anamnese">
              {((modelos.data ?? []) as { id: string; nome: string }[]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
            <button className="secundario">Enviar para o aluno preencher</button>
          </form>
          <table>
            <tbody>
              {((envios.data ?? []) as Envio[]).map((e) => (
                <tr key={e.id}>
                  <td>
                    {e.modelo_nome}
                    <br />
                    <span className="suave">{new Date(e.enviada_em).toLocaleDateString("pt-BR")}</span>
                  </td>
                  <td>
                    {e.status}
                    {e.parq_algum_sim && <span className="etiqueta aviso"> PAR-Q com sim</span>}
                  </td>
                  <td>
                    {e.status !== "enviada" && <Link href={`/pro/anamneses/${e.id}`}>Revisar</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2>Avaliações</h2>
          <table>
            <tbody>
              {((avaliacoes.data ?? []) as Avaliacao[]).map((a) => (
                <tr key={a.id}>
                  <td>
                    {new Date(a.criada_em).toLocaleDateString("pt-BR")} · v{a.versao}
                    <br />
                    <span className="suave">
                      {a.origem}
                      {a.bateria_codigo && ` · ${a.bateria_codigo}`}
                    </span>
                  </td>
                  <td>{a.status}</td>
                  <td>
                    <Link href={`/pro/avaliacoes/${a.id}`}>{a.status === "rascunho" ? "Continuar" : "Abrir"}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
