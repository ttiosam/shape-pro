"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GRUPOS: { titulo: string; links: [string, string][] }[] = [
  { titulo: "Início", links: [["/admin", "Painel"]] },
  {
    titulo: "Pessoas",
    links: [
      ["/admin/usuarios", "Pessoas e planos"],
      ["/admin/profissionais", "Profissionais"],
      ["/admin/acompanhamento", "Acompanhamento"],
    ],
  },
  {
    titulo: "Vendas",
    links: [
      ["/admin/planos", "Planos e preços"],
      ["/atendente", "Caixa da loja"],
      ["/admin/simulador", "Simulador de margem"],
    ],
  },
  {
    titulo: "Engajamento",
    links: [
      ["/admin/gamificacao", "Gamificação e loja"],
      ["/admin/comunidades", "Comunidades"],
    ],
  },
  {
    titulo: "Segurança e dados",
    links: [
      ["/admin/auditoria", "Auditoria"],
      ["/admin/lgpd", "LGPD"],
      ["/tecnico/protocolos", "Protocolos"],
    ],
  },
];

export function NavAdmin() {
  const atual = usePathname();
  const ativo = (href: string) => (href === "/admin" ? atual === "/admin" : atual.startsWith(href));
  return (
    <nav className="nav-admin" aria-label="Administração">
      <span className="nav-admin-titulo">Modo administrador</span>
      {GRUPOS.map((g) => (
        <div key={g.titulo} className="nav-admin-grupo">
          <span className="rotulo suave">{g.titulo}</span>
          {g.links.map(([href, nome]) => (
            <Link key={href} href={href} className={ativo(href) ? "ativo" : undefined} aria-current={ativo(href) ? "page" : undefined}>
              {nome}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
