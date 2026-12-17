"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { LinkMenu, SecaoMenu } from "@/lib/menus";

/**
 * Menu por seções coloridas: só uma aberta por vez; a seção da página atual
 * abre sozinha. No celular vira blocos no topo com os links da seção abaixo.
 */
export function MenuLateral({ titulo, secoes }: { titulo: string; secoes: SecaoMenu[] }) {
  const atual = usePathname();
  const ativo = (l: LinkMenu) =>
    atual === l.href ||
    [...(l.exato ? [] : [l.href]), ...(l.prefixos ?? [])].some((p) => atual.startsWith(`${p}/`));
  const secaoDaPagina = secoes.find((s) => s.links.some(ativo))?.titulo ?? secoes[0]?.titulo ?? null;
  const [aberta, setAberta] = useState<string | null>(secaoDaPagina);
  useEffect(() => setAberta(secaoDaPagina), [secaoDaPagina]);

  return (
    <nav className="menu-lateral" aria-label={titulo}>
      <span className="menu-lateral-titulo">{titulo}</span>
      {secoes.map((s) => {
        const aberto = aberta === s.titulo;
        const idLista = `menu-${s.titulo.replace(/\W+/g, "-")}`;
        return (
          <div
            key={s.titulo}
            className={`menu-lateral-grupo${aberto ? " aberta" : ""}`}
            style={{ "--cor-grupo": s.cor } as React.CSSProperties}
          >
            <button
              type="button"
              className="menu-lateral-cabeca"
              aria-expanded={aberto}
              aria-controls={idLista}
              onClick={() => setAberta(aberto ? null : s.titulo)}
            >
              <span className="menu-lateral-icone" aria-hidden>
                {s.icone}
              </span>
              <span className="menu-lateral-texto">
                <span className="rotulo">{s.titulo}</span>
                {s.dica && <span className="menu-lateral-dica">{s.dica}</span>}
              </span>
              <span className="menu-lateral-seta" aria-hidden>
                ▾
              </span>
            </button>
            {aberto && (
              <div className="menu-lateral-links" id={idLista}>
                {s.links.map((l) => (
                  <Link key={l.href} href={l.href} className={ativo(l) ? "ativo" : undefined} aria-current={ativo(l) ? "page" : undefined}>
                    {l.nome}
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

/** Página com o menu de seções à esquerda (no celular, no topo). */
export function ComMenu({ titulo, secoes, children }: { titulo: string; secoes: SecaoMenu[]; children: React.ReactNode }) {
  return (
    <div className="com-menu">
      <MenuLateral titulo={titulo} secoes={secoes} />
      <div className="com-menu-conteudo">{children}</div>
    </div>
  );
}
