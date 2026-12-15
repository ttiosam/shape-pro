"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONES: Record<string, React.ReactNode> = {
  inicio: <path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z" />,
  evolucao: <path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6" />,
  comunidade: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c.8-3.5 3.2-5 6-5s5.2 1.5 6 5M15 15c3 0 5 1.5 6 4" />
    </>
  ),
  perfil: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
};

function Item({ href, nome, icone, ativo }: { href: string; nome: string; icone: string; ativo: boolean }) {
  return (
    <Link href={href} className={`nav-item${ativo ? " ativo" : ""}`} aria-current={ativo ? "page" : undefined}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONES[icone]}
      </svg>
      {nome}
    </Link>
  );
}

/** Barra inferior do app: Início, Evolução, GO! (treino), Comunidade e Perfil. */
export function NavInferior({ cliente }: { cliente: boolean }) {
  const rota = usePathname();
  const em = (prefixo: string) => (prefixo === "/app" ? rota === "/app" : rota.startsWith(prefixo));
  return (
    <nav className="nav-inferior" aria-label="Navegação principal">
      <Item href="/app" nome="Início" icone="inicio" ativo={em("/app")} />
      {cliente && <Item href="/app/evolucao" nome="Evolução" icone="evolucao" ativo={em("/app/evolucao")} />}
      {cliente && (
        <Link href="/app/treino" className={`nav-go${em("/app/treino") ? " ativo" : ""}`} aria-label="Treinar agora">
          GO!
        </Link>
      )}
      <Item href="/app/comunidade" nome="Comunidade" icone="comunidade" ativo={em("/app/comunidade")} />
      <Item href="/app/perfil" nome="Perfil" icone="perfil" ativo={em("/app/perfil")} />
    </nav>
  );
}
