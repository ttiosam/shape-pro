import Link from "next/link";
import { saude, usuarioAtual } from "@/lib/dados";
import type { Ciclo } from "@/lib/ciclo";
import { medidasDepoisDoCiclo } from "@/lib/comparacao";
import { CicloAvaliacao } from "@/components/CicloAvaliacao";

export const dynamic = "force-dynamic";

interface Linha {
  id: string;
  origem: string;
  versao: number;
  assinada_em: string;
  assinatura_nome: string;
}
interface Online {
  id: string;
  status: string;
  instrucoes: string | null;
  enviada_em: string;
}

const ORIGEM: Record<string, string> = { presencial: "Presencial", personalizada: "Personalizada", online: "Online" };
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function MinhasAvaliacoes() {
  await usuarioAtual();
  const db = await saude();
  const [{ data: lista }, { data: proxima }, { data: online }, { data: cicloR }] = await Promise.all([
    db.rpc("listar_avaliacoes"),
    db.rpc("proxima_reavaliacao"),
    db.rpc("listar_avaliacoes_online"),
    db.rpc("ciclo_atual"),
  ]);
  const ciclo = cicloR as Ciclo | null;
  const medidas = ciclo ? await medidasDepoisDoCiclo(undefined, ciclo) : null;
  const pendentes = ((online ?? []) as Online[]).filter((o) => o.status === "enviada" || o.status === "respondida");
  const avaliacoes = (lista ?? []) as Linha[];

  return (
    <main>
      <h1>Minhas avaliações</h1>
      {ciclo && <CicloAvaliacao ciclo={ciclo} medidas={medidas} visao="aluno" />}
      {!ciclo && proxima && (
        <p>
          Próxima reavaliação: <strong>{data(String(proxima))}</strong>
        </p>
      )}
      {pendentes.length > 0 && (
        <section className="cartao destaque" style={{ marginBottom: 16 }}>
          <h2>Avaliação online pedida pelo seu profissional</h2>
          {pendentes.map((o) => (
            <p key={o.id} className="linha">
              <span>
                Enviada em {data(o.enviada_em)}
                {o.status === "respondida" && " · respondida, aguardando revisão"}
              </span>
              <Link className="botao" href={`/app/online/${o.id}`}>
                {o.status === "enviada" ? "Responder" : "Editar"}
              </Link>
            </p>
          ))}
        </section>
      )}
      <div className="linha" style={{ marginBottom: 16 }}>
        <Link className="botao secundario" href="/app/evolucao">
          Ver minha evolução
        </Link>
        {avaliacoes.length >= 2 && (
          <Link className="botao secundario" href="/app/avaliacoes/comparar">
            Comparar avaliações
          </Link>
        )}
      </div>
      {avaliacoes.length === 0 && <p className="suave">Nenhuma avaliação assinada ainda.</p>}
      <table>
        <tbody>
          {avaliacoes.map((a) => (
            <tr key={a.id}>
              <td>
                <strong>{data(a.assinada_em)}</strong>
                <br />
                <span className="suave">
                  {ORIGEM[a.origem] ?? a.origem} · {a.assinatura_nome}
                  {a.versao > 1 ? ` · versão ${a.versao}` : ""}
                </span>
              </td>
              <td>
                <Link className="botao" href={`/app/avaliacoes/${a.id}`}>
                  Ver resultado
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
