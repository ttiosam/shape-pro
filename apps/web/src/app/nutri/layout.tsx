import { ComMenu } from "@/components/MenuLateral";
import { CORES_SECAO, type SecaoMenu } from "@/lib/menus";
import { exigirPapel } from "@/lib/dados";

const SECOES: SecaoMenu[] = [
  {
    titulo: "Pacientes",
    dica: "Quem compartilhou dados com você",
    cor: CORES_SECAO.azul,
    icone: "●",
    links: [{ href: "/nutri", nome: "Meus pacientes", prefixos: ["/nutri/pacientes"] }],
  },
  {
    titulo: "Minha conta",
    dica: "Avisos e área pessoal",
    cor: CORES_SECAO.lilas,
    icone: "■",
    links: [
      { href: "/app/notificacoes", nome: "Notificações" },
      { href: "/app", nome: "Minha área", exato: true },
    ],
  },
];

export default async function LayoutNutri({ children }: { children: React.ReactNode }) {
  await exigirPapel("nutricionista");
  return (
    <ComMenu titulo="Modo nutricionista" secoes={SECOES}>
      {children}
    </ComMenu>
  );
}
