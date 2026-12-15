import Link from "next/link";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { entrarComunidade } from "@/lib/comunidade-acoes";
import { CORES_COMUNIDADE } from "@/lib/comunidade";
import { Abas } from "../Abas";
import { Avisos } from "../Avisos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comunidades" };

interface ComunidadeLista {
  id: string;
  nome: string;
  descricao: string | null;
  sigla: string;
  cor: string;
  fechada: boolean;
  membros: number;
  minha_situacao: "ativo" | "pendente" | null;
}

export default async function Grupos({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  await usuarioAtual();
  const { data } = await (await engajamento()).rpc("listar_comunidades");
  const lista = (data ?? []) as ComunidadeLista[];
  const minhas = lista.filter((c) => c.minha_situacao === "ativo");
  const outras = lista.filter((c) => c.minha_situacao !== "ativo");

  const Cartao = ({ c }: { c: ComunidadeLista }) => (
    <div className="comunidade-cartao" style={{ background: CORES_COMUNIDADE[c.cor] ?? CORES_COMUNIDADE.azul }}>
      <span className="sigla">{c.sigla}</span>
      <Link href={`/app/comunidade/${c.id}`} className="comunidade-info">
        <strong>{c.nome}</strong>
        <span>
          {c.membros} {Number(c.membros) === 1 ? "membro" : "membros"}
          {c.fechada ? " · grupo fechado" : ""}
        </span>
      </Link>
      {c.minha_situacao === "ativo" ? (
        <Link href={`/app/comunidade/${c.id}`} className="pilula escura">Abrir</Link>
      ) : c.minha_situacao === "pendente" ? (
        <span className="pilula escura">Aguardando</span>
      ) : (
        <form action={entrarComunidade}>
          <input type="hidden" name="comunidade" value={c.id} />
          <input type="hidden" name="voltar" value="/app/comunidade/grupos" />
          <button type="submit" className="pilula escura">{c.fechada ? "Pedir" : "Entrar"}</button>
        </form>
      )}
    </div>
  );

  return (
    <main className="comunidade">
      <h1>Comunidade</h1>
      <Abas ativa="grupos" />
      <Avisos erro={erro} ok={ok} />
      <p className="suave">Participe de grupos com quem tem o mesmo objetivo. Cada comunidade tem o próprio feed.</p>
      {lista.length === 0 && <p className="cartao">As primeiras comunidades estão chegando. Fique de olho!</p>}
      {minhas.length > 0 && (
        <>
          <h2>Minhas comunidades</h2>
          <div className="lista-comunidades">
            {minhas.map((c) => (
              <Cartao key={c.id} c={c} />
            ))}
          </div>
        </>
      )}
      {outras.length > 0 && (
        <>
          <h2>Descobrir</h2>
          <div className="lista-comunidades">
            {outras.map((c) => (
              <Cartao key={c.id} c={c} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
