"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const GRUPOS: { titulo: string; dica?: string; cor: string; icone: string; links: [string, string][] }[] = [
  { titulo: "Início", cor: "#7FD3F0", icone: "◆", links: [["/admin", "Painel"]] },
  {
    titulo: "Pessoas",
    dica: "Alunos, profissionais e planos",
    cor: "#00A7E1",
    icone: "●",
    links: [
      ["/admin/usuarios", "Pessoas e planos"],
      ["/admin/profissionais", "Profissionais"],
      ["/admin/acompanhamento", "Acompanhamento"],
    ],
  },
  {
    titulo: "Vendas",
    dica: "Preços, caixa e margem",
    cor: "#4ADE80",
    icone: "$",
    links: [
      ["/admin/planos", "Planos e preços"],
      ["/atendente", "Caixa da loja"],
      ["/admin/simulador", "Simulador de margem"],
    ],
  },
  {
    titulo: "Engajamento",
    dica: "Conquistas e comunidade",
    cor: "#FFB020",
    icone: "★",
    links: [
      ["/admin/gamificacao", "Gamificação e loja"],
      ["/admin/comunidades", "Comunidades"],
    ],
  },
  {
    titulo: "Segurança e dados",
    dica: "Registros e privacidade",
    cor: "#C4A1FF",
    icone: "■",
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
  const grupoDaPagina = GRUPOS.find((g) => g.links.some(([href]) => ativo(href)))?.titulo ?? GRUPOS[0]!.titulo;
  // Só uma seção aberta por vez: abrir outra fecha a anterior.
  const [aberto, setAberto] = useState<string | null>(grupoDaPagina);
  useEffect(() => setAberto(grupoDaPagina), [grupoDaPagina]);

  return (
    <nav className="nav-admin" aria-label="Administração">
      <span className="nav-admin-titulo">Modo administrador</span>
      {GRUPOS.map((g) => {
        const aberta = aberto === g.titulo;
        const idLista = `nav-admin-${g.titulo.replace(/\W+/g, "-")}`;
        return (
          <div
            key={g.titulo}
            className={`nav-admin-grupo${aberta ? " aberta" : ""}`}
            style={{ "--cor-grupo": g.cor } as React.CSSProperties}
          >
            <button
              type="button"
              className="nav-admin-cabeca"
              aria-expanded={aberta}
              aria-controls={idLista}
              onClick={() => setAberto(aberta ? null : g.titulo)}
            >
              <span className="nav-admin-icone" aria-hidden>
                {g.icone}
              </span>
              <span className="nav-admin-texto">
                <span className="rotulo">{g.titulo}</span>
                {g.dica && <span className="nav-admin-dica">{g.dica}</span>}
              </span>
              <span className="nav-admin-seta" aria-hidden>
                ▾
              </span>
            </button>
            {aberta && (
              <div className="nav-admin-links" id={idLista}>
                {g.links.map(([href, nome]) => (
                  <Link key={href} href={href} className={ativo(href) ? "ativo" : undefined} aria-current={ativo(href) ? "page" : undefined}>
                    {nome}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
