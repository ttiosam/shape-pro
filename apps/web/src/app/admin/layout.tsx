import Link from "next/link";
import { exigirPapel } from "@/lib/dados";

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirPapel("admin");
  return (
    <>
      <nav className="topo linha" aria-label="Administração">
        <Link href="/admin/usuarios">Usuários e assinaturas</Link>
        <Link href="/admin/profissionais">Profissionais</Link>
        <Link href="/admin/planos">Planos</Link>
        <Link href="/admin/acompanhamento">Acompanhamento</Link>
        <Link href="/admin/gamificacao">Gamificação e loja</Link>
        <Link href="/atendente">Caixa</Link>
        <Link href="/tecnico/protocolos">Protocolos</Link>
      </nav>
      {children}
    </>
  );
}
