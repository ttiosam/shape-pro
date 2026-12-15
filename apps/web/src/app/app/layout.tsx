import { usuarioAtual } from "@/lib/dados";
import { NavInferior } from "@/components/NavInferior";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual();
  return (
    <div className="com-nav-inferior">
      {children}
      <NavInferior cliente={usuario.papel === "cliente"} />
    </div>
  );
}
