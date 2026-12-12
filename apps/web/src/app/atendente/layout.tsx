import Link from "next/link";
import { exigirPapel } from "@/lib/dados";

export default async function LayoutAtendente({ children }: { children: React.ReactNode }) {
  await exigirPapel("atendente", "admin");
  return (
    <>
      <nav className="topo linha" aria-label="Atendimento">
        <Link href="/atendente">Caixa</Link>
        <Link href="/app">Minha área</Link>
      </nav>
      {children}
    </>
  );
}
