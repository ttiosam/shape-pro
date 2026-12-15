import Link from "next/link";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { NOMES_PAPEL } from "@/lib/regras";
import { publicarConquista, salvarConfigSocial } from "@/lib/comunidade-acoes";
import { SeloConquista } from "@/components/CartaoPost";
import type { Painel } from "@/lib/painel";
import { TrocarFoto } from "./TrocarFoto";
import { Avisos } from "../comunidade/Avisos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meu perfil" };

interface Compartilhavel {
  chave: string;
  tipo: string;
  titulo: string;
  detalhe: string;
  valor: string;
  publicada: boolean;
}

export default async function Perfil({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const usuario = await usuarioAtual();
  const eng = await engajamento();
  const cliente = usuario.papel === "cliente";
  const [{ data: painel }, { data: conquistas }, { data: config }] = await Promise.all([
    cliente ? eng.rpc("meu_painel") : Promise.resolve({ data: null }),
    eng.rpc("minhas_conquistas_compartilhaveis"),
    eng.from("config_social").select("postar_conquistas").eq("usuario_id", usuario.id).maybeSingle(),
  ]);
  const p = painel as Painel | null;
  const lista = ((conquistas ?? []) as Compartilhavel[]).reverse();

  return (
    <main className="perfil">
      <h1>Meu perfil</h1>
      <p className="suave">
        {usuario.nome} · {NOMES_PAPEL[usuario.papel]}
        {p ? ` · nível ${p.nivel}` : ""}
      </p>
      <Avisos erro={erro} ok={ok} />
      <section className="cartao">
        <TrocarFoto usuarioId={usuario.id} nome={usuario.nome} atual={usuario.avatar_path} />
      </section>

      {p && (
        <div className="trio">
          <div className="cartao mini"><span className="numero-grande">{p.semanas_seguidas}</span><span className="suave pequeno">semanas seguidas</span></div>
          <div className="cartao mini"><span className="numero-grande">{p.total_treinos}</span><span className="suave pequeno">treinos no total</span></div>
          <div className="cartao mini"><span className="numero-grande">{p.desafios_concluidos}</span><span className="suave pequeno">desafios</span></div>
        </div>
      )}

      <section>
        <h2>Minhas conquistas</h2>
        {lista.length === 0 && <p className="suave">Treine para desbloquear: 10 treinos, 2 semanas seguidas na meta, novos níveis e desafios.</p>}
        <div className="lista-conquistas">
          {lista.map((c) => (
            <div key={c.chave} className="cartao-cor azul conquista-pendente">
              <SeloConquista c={c} />
              <div className="linha">
                <Link className="botao escuro" href={`/app/comunidade/stories?chave=${encodeURIComponent(c.chave)}`}>
                  Card para Stories
                </Link>
                {!c.publicada && (
                  <form action={publicarConquista}>
                    <input type="hidden" name="chave" value={c.chave} />
                    <input type="hidden" name="voltar" value="/app/perfil" />
                    <button type="submit" className="botao contorno-escuro">Publicar no feed</button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="cartao">
        <h2 style={{ marginTop: 0 }}>Comunidade</h2>
        <form action={salvarConfigSocial} className="pilha">
          <label className="check">
            <input type="checkbox" name="postar_conquistas" defaultChecked={!!(config as { postar_conquistas: boolean } | null)?.postar_conquistas} />
            <span>Publicar sozinho no feed quando eu subir de nível ou concluir um desafio.</span>
          </label>
          <input type="hidden" name="voltar" value="/app/perfil" />
          <button type="submit" className="secundario">Salvar</button>
        </form>
        <p className="suave pequeno">Outros membros veem só seu nome, foto e nível. Medidas e dados de saúde nunca vão para a comunidade.</p>
      </section>

      <p className="linha">
        <Link className="botao secundario" href="/app/privacidade">Privacidade e consentimentos</Link>
        <a className="botao secundario" href="/sair">Sair</a>
      </p>
    </main>
  );
}
