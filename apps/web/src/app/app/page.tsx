import Link from "next/link";
import { ehResponsavelTecnico, engajamento, planoAtivo, usuarioAtual } from "@/lib/dados";
import { NOMES_PAPEL } from "@/lib/regras";
import { Avatar } from "@/components/Avatar";
import { EnviarFotoPendente } from "@/components/EnviarFotoPendente";

export const dynamic = "force-dynamic";

export default async function MinhaArea({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const usuario = await usuarioAtual();
  const plano = await planoAtivo();
  const rt = await ehResponsavelTecnico();
  const { count: naoLidas } = await (await engajamento())
    .from("notificacao")
    .select("id", { count: "exact", head: true })
    .is("lida_em", null);
  const fim = plano?.fim ? new Date(plano.fim).toLocaleDateString("pt-BR") : null;

  return (
    <main>
      {erro === "sem-permissao" && <p className="erro">Você não tem acesso a essa área.</p>}
      <EnviarFotoPendente usuarioId={usuario.id} temFoto={!!usuario.avatar_path} />
      <div className="saudacao">
        <Link href="/app/perfil" aria-label="Meu perfil">
          <Avatar nome={usuario.nome} path={usuario.avatar_path} tamanho={56} />
        </Link>
        <div>
          <h1>Olá, {usuario.nome.split(" ")[0]}</h1>
          <p className="suave">{NOMES_PAPEL[usuario.papel]}</p>
        </div>
      </div>

      {usuario.papel === "cliente" && (
        <section className="cartao">
          <h2>Seu plano</h2>
          {plano ? (
            <p>
              <strong>{plano.plano_nome}</strong>
              {fim && <span className="suave"> · válido até {fim}</span>}
              {plano.desconto_membro_pct > 0 && (
                <>
                  <br />
                  Preço de membro na loja: {Number(plano.desconto_membro_pct)}% de desconto.
                </>
              )}
            </p>
          ) : (
            <p>
              Você ainda não tem um plano ativo. Comece pela avaliação física na loja SHAPE ou{" "}
              <Link href="/app/planos">veja os planos</Link>.
            </p>
          )}
        </section>
      )}

      <h2>Atalhos</h2>
      <div className="linha">
        {usuario.papel === "cliente" && (
          <Link className="botao" href="/app/treino">
            Meu treino
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/agenda">
            Agenda
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/chat">
            Mensagens
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/conquistas">
            Conquistas
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/loja">
            Loja e cartão de membro
          </Link>
        )}
        {usuario.papel === "atendente" && (
          <Link className="botao" href="/atendente">
            Caixa: cupons e cartão de membro
          </Link>
        )}
        {usuario.papel === "nutricionista" && (
          <Link className="botao" href="/nutri">
            Meus pacientes
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/pagamentos">
            Plano e pagamentos
          </Link>
        )}
        <Link className="botao secundario" href="/app/notificacoes">
          Notificações{naoLidas ? ` (${naoLidas})` : ""}
        </Link>
        {usuario.papel === "cliente" && (
          <Link className="botao" href="/app/anamneses">
            Minhas anamneses
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao" href="/app/avaliacoes">
            Minhas avaliações
          </Link>
        )}
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/evolucao">
            Minha evolução
          </Link>
        )}
        {usuario.papel === "profissional" && (
          <Link className="botao" href="/pro">
            Meus alunos e avaliações
          </Link>
        )}
        <Link className="botao secundario" href="/app/privacidade">
          Privacidade e consentimentos
        </Link>
        {usuario.papel === "cliente" && (
          <Link className="botao secundario" href="/app/profissional">
            Sou profissional de Educação Física
          </Link>
        )}
        {(usuario.papel === "admin" || rt) && (
          <Link className="botao secundario" href="/tecnico/protocolos">
            Protocolos e tabelas
          </Link>
        )}
        {usuario.papel === "admin" && (
          <Link className="botao" href="/admin">
            Painel do administrador
          </Link>
        )}
        <a className="botao secundario" href="/sair">
          Sair
        </a>
      </div>
    </main>
  );
}
