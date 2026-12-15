import Link from "next/link";
import { usuarioAtual } from "@/lib/dados";
import { NOMES_PAPEL } from "@/lib/regras";
import { TrocarFoto } from "./TrocarFoto";

export const dynamic = "force-dynamic";

export default async function Perfil() {
  const usuario = await usuarioAtual();
  return (
    <main>
      <h1>Meu perfil</h1>
      <p className="suave">
        {usuario.nome} · {NOMES_PAPEL[usuario.papel]}
      </p>
      <section className="cartao">
        <TrocarFoto usuarioId={usuario.id} nome={usuario.nome} atual={usuario.avatar_path} />
      </section>
      <p className="linha">
        <Link className="botao secundario" href="/app/privacidade">
          Privacidade e consentimentos
        </Link>
        <a className="botao secundario" href="/sair">
          Sair
        </a>
      </p>
    </main>
  );
}
