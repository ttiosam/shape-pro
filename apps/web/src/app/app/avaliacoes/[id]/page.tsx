import Link from "next/link";
import { redirect } from "next/navigation";
import { ResumoAvaliacao } from "@/components/ResumoAvaliacao";
import { saude, usuarioAtual } from "@/lib/dados";
import { carregarResumo } from "@/lib/resultados";
import { Compartilhar, type LinkCompartilhado } from "./Compartilhar";

export const dynamic = "force-dynamic";

export default async function ResultadoAvaliacao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const usuario = await usuarioAtual();
  const dados = await carregarResumo(id);
  if (!dados) redirect("/app/avaliacoes");
  const { avaliacao, resumo } = dados;
  const assinada = avaliacao.status === "assinada";
  const ehAluno = avaliacao.aluno_id === usuario.id;
  const ehNutri = usuario.papel === "nutricionista";
  const links = assinada && !ehNutri ? (await (await saude()).rpc("listar_compartilhamentos", { p_avaliacao: id })).data : [];

  return (
    <main>
      <div className="linha nao-imprimir" style={{ marginBottom: 16 }}>
        {ehAluno ? (
          <>
            <Link className="botao secundario" href="/app/avaliacoes">
              Minhas avaliações
            </Link>
            <Link className="botao secundario" href="/app/evolucao">
              Minha evolução
            </Link>
          </>
        ) : ehNutri ? (
          <Link className="botao secundario" href={`/nutri/pacientes/${avaliacao.aluno_id}`}>
            Voltar ao paciente
          </Link>
        ) : (
          <>
            <Link className="botao secundario" href={`/pro/avaliacoes/${id}`}>
              Abrir a sessão
            </Link>
            <Link className="botao secundario" href={`/pro/alunos/${avaliacao.aluno_id}/evolucao`}>
              Evolução do aluno
            </Link>
          </>
        )}
        {assinada && !ehNutri && (
          <a className="botao" href={`/app/avaliacoes/${id}/pdf`}>
            Baixar PDF
          </a>
        )}
      </div>
      {avaliacao.status !== "assinada" && (
        <p className="aviso">
          {avaliacao.status === "rascunho" ? "Rascunho: os valores ainda podem mudar." : "Esta versão foi substituída por uma correção."}
        </p>
      )}
      <ResumoAvaliacao resumo={resumo} />
      {assinada && !ehNutri && <Compartilhar avaliacaoId={id} links={(links ?? []) as LinkCompartilhado[]} />}
    </main>
  );
}
