import { ComMenu } from "@/components/MenuLateral";
import { exigirGestorCatalogo } from "@/lib/dados";
import { SECOES_ADMIN, secoesProfissional } from "@/lib/menus";

/** Protocolos: o admin vê o menu do admin; o responsável técnico, o do profissional. */
export default async function LayoutTecnico({ children }: { children: React.ReactNode }) {
  const { usuario } = await exigirGestorCatalogo();
  const admin = usuario.papel === "admin";
  return (
    <ComMenu titulo={admin ? "Modo administrador" : "Modo profissional"} secoes={admin ? SECOES_ADMIN : secoesProfissional(true, true)}>
      {children}
    </ComMenu>
  );
}
