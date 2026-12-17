import Link from "next/link";
import { saude } from "@/lib/dados";
import { DIAS, MODALIDADES, descreverBloco, descreverPrescricao, formatarTempo, rotulosDeGrupo, treinoDoDia } from "@/lib/treino";
import { programaAtual } from "./dados";

export const dynamic = "force-dynamic";

interface Execucao {
  id: string;
  treino_id: string;
  treino_nome: string;
  iniciada_em: string;
  concluida_em: string | null;
  duracao_s: number | null;
  series: number;
  volume_kg: number;
}

const dias = (d: number[]) => (d.length ? d.map((x) => DIAS[x]).join(", ") : "dia livre");

export default async function MeuTreino() {
  const programa = await programaAtual();
  const { data: hist } = await (await saude()).rpc("historico_execucoes", { p_limite: 20 });
  const execucoes = (hist ?? []) as Execucao[];

  if (!programa) {
    return (
      <main>
        <h1>Meu treino</h1>
        <p className="suave">
          Você ainda não tem um treino publicado. O seu profissional monta o programa depois da avaliação física.
        </p>
        <Link href="/app" className="voltar">← Voltar</Link>
      </main>
    );
  }

  const sugerido = treinoDoDia(programa.treinos, new Date(), execucoes[0]?.treino_id);

  return (
    <main>
      <h1>{programa.nome}</h1>
      {programa.objetivo && <p>{programa.objetivo}</p>}
      <p className="suave">
        Prescrito por {programa.assinatura_nome} · CREF {programa.assinatura_cref}
        {programa.fim && ` · válido até ${new Date(`${programa.fim}T12:00:00`).toLocaleDateString("pt-BR")}`}
      </p>
      {programa.observacoes && <p className="aviso">{programa.observacoes}</p>}

      {programa.treinos.map((t) => {
        const rotulos = rotulosDeGrupo(t.exercicios);
        return (
          <section key={t.id} className="cartao" style={{ marginBottom: 16 }}>
            <div className="linha" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>
                {t.nome} {sugerido?.id === t.id && <span className="etiqueta">sugerido para hoje</span>}
              </h2>
              <Link className={sugerido?.id === t.id ? "botao" : "botao secundario"} href={`/app/treino/${t.id}`}>
                Começar
              </Link>
            </div>
            <p className="suave">{dias(t.dias_semana)}</p>
            {t.observacoes && <p>{t.observacoes}</p>}
            <ol className="lista-treino">
              {t.exercicios.map((e, i) => (
                <li key={e.id}>
                  <strong>{rotulos[i]}</strong> {e.exercicio.nome}
                  <br />
                  <span className="suave">
                    {descreverPrescricao(e)}
                    {e.metodo !== "normal" && ` · ${e.metodo_nome}`}
                    {e.alternativo && ` · alternativo: ${e.alternativo.nome}`}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {programa.aerobicos.length > 0 && (
        <>
          <h2>Aeróbico</h2>
          {programa.aerobicos.map((a) => (
            <section key={a.id} className="cartao" style={{ marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>
                {a.nome} <span className="suave">· {MODALIDADES[a.modalidade] ?? a.modalidade} · {dias(a.dias_semana)}</span>
              </h3>
              <ol>
                {a.blocos.map((b, i) => (
                  <li key={i}>
                    {b.tipo === "intervalado" ? "Intervalado: " : "Contínuo: "}
                    {descreverBloco(b)}
                  </li>
                ))}
              </ol>
              {a.observacoes && <p className="suave">{a.observacoes}</p>}
            </section>
          ))}
        </>
      )}

      {execucoes.length > 0 && (
        <>
          <h2>Histórico</h2>
          <table>
            <tbody>
              {execucoes.map((x) => (
                <tr key={x.id}>
                  <td>{new Date(x.iniciada_em).toLocaleDateString("pt-BR")}</td>
                  <td>{x.treino_nome}</td>
                  <td>
                    {x.series} séries · {Number(x.volume_kg).toLocaleString("pt-BR")} kg
                    {x.duracao_s != null && ` · ${formatarTempo(x.duracao_s)}`}
                    {!x.concluida_em && <span className="etiqueta"> não concluído</span>}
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
