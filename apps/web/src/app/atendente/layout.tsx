import { ComMenu } from "@/components/MenuLateral";
import { CORES_SECAO, type SecaoMenu } from "@/lib/menus";
import { exigirPapel } from "@/lib/dados";

const SECOES: SecaoMenu[] = [
  {
    titulo: "Loja",
    dica: "Cupons e preço de membro",
    cor: CORES_SECAO.verde,
    icone: "$",
    links: [{ href: "/atendente", nome: "Caixa" }],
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

export default async function LayoutAtendente({ children }: { children: React.ReactNode }) {
  const u = await exigirPapel("atendente", "admin");
  const secoes =
    u.papel === "admin"
      ? [...SECOES.slice(0, 1), { ...SECOES[1]!, links: [{ href: "/admin", nome: "Voltar ao modo administrador" }, ...SECOES[1]!.links] }]
      : SECOES;
  return (
    <ComMenu titulo="Caixa da loja" secoes={secoes}>
      {children}
    </ComMenu>
  );
}
