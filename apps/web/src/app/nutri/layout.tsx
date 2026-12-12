import Link from "next/link";
import { exigirPapel } from "@/lib/dados";

export default async function LayoutNutri({ children }: { children: React.ReactNode }) {
  await exigirPapel("nutricionista");
  return (
    <>
      <nav className="topo linha" aria-label="Nutricionista">
        <Link href="/nutri">Meus pacientes</Link>
        <Link href="/app/notificacoes">Notificações</Link>
      </nav>
      {children}
    </>
  );
}
