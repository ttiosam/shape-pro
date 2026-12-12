import Link from "next/link";
import { engajamento } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Conversa {
  aluno_id: string;
  aluno_nome: string;
  ultima_em: string | null;
  nao_lidas: number;
  liberado: boolean;
}

export default async function ConversasProfissional() {
  const { data } = await (await engajamento()).rpc("minhas_conversas");
  const lista = (data ?? []) as Conversa[];
  return (
    <main>
      <h1>Mensagens</h1>
      <table>
        <tbody>
          {lista.map((c) => (
            <tr key={c.aluno_id}>
              <td>
                <Link href={`/pro/chat/${c.aluno_id}`}>
                  <strong>{c.aluno_nome}</strong>
                </Link>
                {!c.liberado && <span className="suave"> · plano sem chat</span>}
              </td>
              <td>{c.ultima_em ? new Date(c.ultima_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</td>
              <td>{c.nao_lidas > 0 && <span className="etiqueta aviso">{c.nao_lidas} nova(s)</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
