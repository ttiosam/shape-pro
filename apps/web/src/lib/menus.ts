/** Seções dos menus laterais (dados puros, usados no servidor e no cliente). */

export interface LinkMenu {
  href: string;
  nome: string;
  /** Outras rotas que também marcam este item (ex.: páginas internas de um aluno). */
  prefixos?: string[];
  /** O href não vale como prefixo (só a rota exata e os prefixos). */
  exato?: boolean;
}

export interface SecaoMenu {
  titulo: string;
  dica?: string;
  cor: string;
  icone: string;
  links: LinkMenu[];
}

/** Cores das seções, iguais em todos os modos. */
export const CORES_SECAO = {
  inicio: "#7FD3F0",
  azul: "#00A7E1",
  verde: "#4ADE80",
  laranja: "#FFB020",
  lilas: "#C4A1FF",
} as const;

export const SECOES_ADMIN: SecaoMenu[] = [
  { titulo: "Início", cor: CORES_SECAO.inicio, icone: "◆", links: [{ href: "/admin", nome: "Painel", exato: true }] },
  {
    titulo: "Pessoas",
    dica: "Alunos, profissionais e planos",
    cor: CORES_SECAO.azul,
    icone: "●",
    links: [
      { href: "/admin/usuarios", nome: "Pessoas e planos" },
      { href: "/admin/profissionais", nome: "Profissionais" },
      { href: "/admin/acompanhamento", nome: "Acompanhamento" },
    ],
  },
  {
    titulo: "Vendas",
    dica: "Preços, caixa e margem",
    cor: CORES_SECAO.verde,
    icone: "$",
    links: [
      { href: "/admin/planos", nome: "Planos e preços" },
      { href: "/atendente", nome: "Caixa da loja" },
      { href: "/admin/simulador", nome: "Simulador de margem" },
    ],
  },
  {
    titulo: "Engajamento",
    dica: "Temporadas, conquistas e comunidade",
    cor: CORES_SECAO.laranja,
    icone: "★",
    links: [
      { href: "/admin/temporadas", nome: "Temporadas" },
      { href: "/admin/gamificacao", nome: "Gamificação e loja" },
      { href: "/admin/comunidades", nome: "Comunidades" },
    ],
  },
  {
    titulo: "Conteúdo",
    dica: "Animações e vídeos dos exercícios",
    cor: CORES_SECAO.azul,
    icone: "▶",
    links: [{ href: "/admin/animacoes", nome: "Animações dos exercícios" }],
  },
  {
    titulo: "Segurança e dados",
    dica: "Registros e privacidade",
    cor: CORES_SECAO.lilas,
    icone: "■",
    links: [
      { href: "/admin/auditoria", nome: "Auditoria" },
      { href: "/admin/lgpd", nome: "LGPD" },
      { href: "/tecnico/protocolos", nome: "Protocolos" },
    ],
  },
];

/** Seções do modo profissional. Treino e mensagens só para educador físico (CREF). */
export function secoesProfissional(educador: boolean, rt = false): SecaoMenu[] {
  const secoes: SecaoMenu[] = [
    {
      titulo: "Alunos",
      dica: educador ? "Lista, agenda e mensagens" : "Lista e agenda",
      cor: CORES_SECAO.azul,
      icone: "●",
      links: [
        { href: "/pro", nome: "Meus alunos", exato: true, prefixos: ["/pro/alunos", "/pro/programas", "/pro/execucoes"] },
        { href: "/pro/agenda", nome: "Agenda" },
        ...(educador ? [{ href: "/pro/chat", nome: "Mensagens" }] : []),
      ],
    },
    {
      titulo: "Avaliação",
      dica: "Avaliações físicas e anamneses",
      cor: CORES_SECAO.verde,
      icone: "✚",
      links: [
        { href: "/pro/avaliacao-fisica", nome: "Avaliação física", prefixos: ["/pro/avaliacoes", "/pro/anamneses"] },
        ...(rt ? [{ href: "/tecnico/protocolos", nome: "Protocolos (RT)" }] : []),
      ],
    },
  ];
  if (educador)
    secoes.push({
      titulo: "Treino",
      dica: "Exercícios e modelos",
      cor: CORES_SECAO.laranja,
      icone: "★",
      links: [
        { href: "/pro/exercicios", nome: "Exercícios" },
        { href: "/pro/modelos", nome: "Modelos de treino" },
      ],
    });
  secoes.push({
    titulo: "Minha conta",
    dica: "Avisos e área pessoal",
    cor: CORES_SECAO.lilas,
    icone: "■",
    links: [
      { href: "/app/notificacoes", nome: "Notificações" },
      { href: "/app", nome: "Minha área", exato: true },
    ],
  });
  return secoes;
}

