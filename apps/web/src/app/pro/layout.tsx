import { redirect } from "next/navigation";
import { ComMenu } from "@/components/MenuLateral";
import { core, ehResponsavelTecnico, usuarioAtual } from "@/lib/dados";
import { secoesProfissional } from "@/lib/menus";

export default async function LayoutPro({ children }: { children: React.ReactNode }) {
  await usuarioAtual();
  const { data } = await (await core()).rpc("eh_profissional_ativo");
  if (data !== true) redirect("/app?erro=sem-permissao");
  const educador = (await (await core()).rpc("eh_educador_fisico")).data === true;
  const rt = educador && (await ehResponsavelTecnico());
  return (
    <ComMenu titulo="Modo profissional" secoes={secoesProfissional(educador, rt)}>
      {children}
    </ComMenu>
  );
}
