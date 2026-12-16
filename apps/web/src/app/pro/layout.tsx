import Link from "next/link";
import { redirect } from "next/navigation";
import { core, usuarioAtual } from "@/lib/dados";

export default async function LayoutPro({ children }: { children: React.ReactNode }) {
  await usuarioAtual();
  const { data } = await (await core()).rpc("eh_profissional_ativo");
  if (data !== true) redirect("/app?erro=sem-permissao");
  return (
    <>
      <nav className="topo linha" aria-label="Profissional">
        <Link href="/pro">Meus alunos</Link>
        <Link href="/pro/avaliacao-fisica">Avaliação física</Link>
        <Link href="/pro/agenda">Agenda</Link>
        <Link href="/pro/chat">Mensagens</Link>
        <Link href="/pro/exercicios">Exercícios</Link>
        <Link href="/app/notificacoes">Notificações</Link>
      </nav>
      {children}
    </>
  );
}
