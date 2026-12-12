import Link from "next/link";
import { saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Paciente {
  aluno_id: string;
  nome: string;
  sexo: string;
  idade: number;
  concedido_em: string;
}

export default async function MeusPacientes() {
  const { data, error } = await (await saude()).rpc("meus_pacientes");
  const lista = (data ?? []) as Paciente[];
  return (
    <main>
      <h1>Meus pacientes</h1>
      <p className="suave">
        Acesso somente leitura, concedido por cada aluno. Quando o aluno revoga, o paciente sai desta lista. Todo acesso fica registrado.
      </p>
      {error && <p className="erro">{error.message}</p>}
      {lista.length === 0 && <p className="suave">Nenhum aluno compartilhou dados com você.</p>}
      <table>
        <tbody>
          {lista.map((p) => (
            <tr key={p.aluno_id}>
              <td>
                <Link href={`/nutri/pacientes/${p.aluno_id}`}>
                  <strong>{p.nome}</strong>
                </Link>
                <br />
                <span className="suave">
                  {p.idade} anos · {p.sexo}
                </span>
              </td>
              <td>desde {new Date(p.concedido_em).toLocaleDateString("pt-BR")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
