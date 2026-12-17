import { exigirPapel } from "@/lib/dados";
import { NavAdmin } from "./NavAdmin";

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirPapel("admin");
  return (
    <div className="admin">
      <NavAdmin />
      <div className="admin-conteudo">{children}</div>
    </div>
  );
}
