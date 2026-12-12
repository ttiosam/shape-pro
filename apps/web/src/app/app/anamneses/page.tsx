import Link from "next/link";
import { saude, usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Linha {
  id: string;
  modelo_nome: string;
  status: string;
  enviada_em: string;
}

const STATUS: Record<string, string> = {
  enviada: "Aguardando suas respostas",
  respondida: "Respondida; o profissional vai revisar",
  revisada: "Revisada pelo profissional",
};

export default async function MinhasAnamneses() {
  await usuarioAtual();
  const { data } = await (await saude()).rpc("listar_anamneses");
  const linhas = (data ?? []) as Linha[];
  return (
    <main>
      <h1>Anamneses</h1>
      {linhas.length === 0 && <p className="suave">Nenhuma anamnese enviada para você.</p>}
      <table>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id}>
              <td>
                <strong>{l.modelo_nome}</strong>
                <br />
                <span className="suave">enviada em {new Date(l.enviada_em).toLocaleDateString("pt-BR")}</span>
              </td>
              <td>{STATUS[l.status] ?? l.status}</td>
              <td>
                {l.status === "enviada" || l.status === "respondida" ? (
                  <Link className="botao" href={`/app/anamneses/${l.id}`}>
                    {l.status === "enviada" ? "Responder" : "Editar respostas"}
                  </Link>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
