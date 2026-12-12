import Link from "next/link";
import { saude } from "@/lib/dados";

export const dynamic = "force-dynamic";

interface Aluno {
  aluno_id: string;
  nome: string;
  sexo: string;
  idade: number;
  consentimento_saude: boolean;
  ultima_avaliacao: string | null;
  anamneses_pendentes: number;
}

export default async function MeusAlunos() {
  const { data, error } = await (await saude()).rpc("meus_alunos");
  const alunos = (data ?? []) as Aluno[];
  return (
    <main>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <h1>Meus alunos</h1>
        <div className="linha">
          <Link className="botao secundario" href="/pro/exercicios">
            Biblioteca de exercícios
          </Link>
          <Link className="botao secundario" href="/pro/modelos">
            Modelos de avaliação personalizada
          </Link>
        </div>
      </div>
      {error && <p className="erro">{error.message}</p>}
      {alunos.length === 0 && <p className="suave">Nenhum aluno vinculado. O vínculo é feito pela SHAPE no painel do admin.</p>}
      <table>
        <thead>
          <tr>
            <th>Aluno</th>
            <th>Última avaliação</th>
            <th>Pendências</th>
          </tr>
        </thead>
        <tbody>
          {alunos.map((a) => (
            <tr key={a.aluno_id}>
              <td>
                <Link href={`/pro/alunos/${a.aluno_id}`}>
                  <strong>{a.nome}</strong>
                </Link>
                <br />
                <span className="suave">
                  {a.idade} anos · {a.sexo}
                </span>
              </td>
              <td>{a.ultima_avaliacao ? new Date(a.ultima_avaliacao).toLocaleDateString("pt-BR") : "Nunca avaliado"}</td>
              <td>
                {!a.consentimento_saude && <span className="etiqueta aviso">Sem consentimento de saúde</span>}{" "}
                {a.anamneses_pendentes > 0 && (
                  <span className="etiqueta">{a.anamneses_pendentes} anamnese(s) para revisar</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
