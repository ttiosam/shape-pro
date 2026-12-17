import { ComMenu } from "@/components/MenuLateral";
import { exigirPapel } from "@/lib/dados";
import { SECOES_ADMIN } from "@/lib/menus";

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirPapel("admin");
  return (
    <ComMenu titulo="Modo administrador" secoes={SECOES_ADMIN}>
      {children}
    </ComMenu>
  );
}
