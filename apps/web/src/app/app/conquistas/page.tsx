import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { engajamento, exigirPapel } from "@/lib/dados";
import { descreverLancamento, progressoNivel, type Lancamento, type Nivel } from "@/lib/gamificacao";

export const dynamic = "force-dynamic";

interface Conquistas {
  xp: number;
  nivel: string;
  niveis: Nivel[];
  saldo: number;
  a_vencer_30d: number;
  teto_mensal: number;
  coins_mes: number;
  validade_meses: number;
  bloqueado: boolean;
}
interface Desafio {
  id: string;
  titulo: string;
  descricao: string | null;
  meta_treinos: number;
  coins: number;
  xp: number;
  inicio: string;
  fim: string;
}
interface Regra {
  evento: string;
  nome: string;
  coins: number;
  xp: number;
  conta_no_teto: boolean;
}

const voltar = (q: string): never => redirect(`/app/conquistas?${q}`);
const data = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR");

async function participar(form: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await engajamento()).rpc("participar_desafio", { p_desafio: String(form.get("desafio")) });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/conquistas");
  voltar("ok=Inscrição feita. Os treinos do período contam automaticamente.");
}

async function informarIndicacao(form: FormData) {
  "use server";
  await exigirPapel("cliente");
  const { error } = await (await engajamento()).rpc("informar_indicacao", { p_codigo: String(form.get("codigo") ?? "") });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  voltar("ok=Indicação registrada. Quem indicou recebe os coins quando você assinar um plano.");
}

export default async function Conquistas({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const usuario = await exigirPapel("cliente");
  const eng = await engajamento();
  const [{ data: resumo }, { data: extrato }, { data: desafios }, { data: participacoes }, { data: regras }, { data: codigo }, { data: indicacao }] =
    await Promise.all([
      eng.rpc("minhas_conquistas"),
      eng.from("ledger_coins").select("id, origem, evento, valor, observacao, criado_em, expira_em").order("criado_em", { ascending: false }).limit(40),
      eng.from("desafio").select("id, titulo, descricao, meta_treinos, coins, xp, inicio, fim").gte("fim", new Date().toISOString().slice(0, 10)).order("fim"),
      eng.from("participacao_desafio").select("desafio_id, concluido_em"),
      eng.from("regra_pontos").select("evento, nome, coins, xp, conta_no_teto").eq("ativo", true).order("coins"),
      eng.rpc("meu_codigo_indicacao"),
      eng.from("indicacao").select("indicado_id").eq("indicado_id", usuario.id).maybeSingle(),
    ]);
  const c = resumo as Conquistas;
  const p = progressoNivel(c.xp, c.niveis);
  const inscrito = new Map(((participacoes ?? []) as { desafio_id: string; concluido_em: string | null }[]).map((x) => [x.desafio_id, x.concluido_em]));

  return (
    <main>
      <p>
        <Link href="/app">← Minha área</Link>
      </p>
      <h1>Conquistas</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      {c.bloqueado && (
        <p className="aviso">Sua pontuação está em revisão pela equipe SHAPE. Os coins que você já tem continuam valendo.</p>
      )}

      <div className="grade">
        <section className="cartao">
          <h2>Nível</h2>
          <p className="numero-destaque">{p.atual.nome}</p>
          <p>{c.xp.toLocaleString("pt-BR")} XP</p>
          {p.proximo ? (
            <>
              <progress max={1} value={p.fracao} aria-label={`Progresso até ${p.proximo.nome}`} />
              <p className="suave">
                Faltam {p.falta.toLocaleString("pt-BR")} XP para {p.proximo.nome}. XP não vence.
              </p>
            </>
          ) : (
            <p className="suave">Último nível. XP não vence.</p>
          )}
        </section>
        <section className="cartao">
          <h2>Shape Coins</h2>
          <p className="numero-destaque">{c.saldo.toLocaleString("pt-BR")}</p>
          {c.a_vencer_30d > 0 && <p className="aviso">{c.a_vencer_30d} vencem nos próximos 30 dias.</p>}
          <p className="suave">
            Este mês: {c.coins_mes} de {c.teto_mensal} (indicações ficam fora desse limite). Cada coin vale {c.validade_meses} meses.
          </p>
          <Link className="botao" href="/app/loja">
            Trocar na loja
          </Link>
        </section>
      </div>

      <h2>Como ganhar</h2>
      <table>
        <thead>
          <tr>
            <th>Ação</th>
            <th>Coins</th>
            <th>XP</th>
          </tr>
        </thead>
        <tbody>
          {((regras ?? []) as Regra[]).map((r) => (
            <tr key={r.evento}>
              <td>
                {r.nome}
                {r.evento === "treino_concluido" && <span className="suave"> (1 por dia, treino de pelo menos 15 min)</span>}
                {!r.conta_no_teto && <span className="suave"> (fora do limite mensal)</span>}
              </td>
              <td>{r.evento === "desafio" ? "varia" : r.coins}</td>
              <td>{r.evento === "desafio" ? "varia" : r.xp}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="suave">Pontos vêm só de constância. Medidas corporais e dados de saúde nunca contam pontos.</p>

      <h2>Desafios</h2>
      {(desafios ?? []).length === 0 && <p className="suave">Nenhum desafio aberto agora.</p>}
      <ul className="lista-agenda">
        {((desafios ?? []) as Desafio[]).map((d) => {
          const estado = inscrito.get(d.id);
          return (
            <li key={d.id} className="cartao">
              <strong>{d.titulo}</strong>
              <br />
              {d.meta_treinos} treinos entre {data(d.inicio)} e {data(d.fim)} · {d.coins} coins e {d.xp} XP
              {d.descricao && <p className="suave">{d.descricao}</p>}
              {estado ? (
                <p>
                  <span className="etiqueta">Concluído</span>
                </p>
              ) : estado === null ? (
                <p>
                  <span className="etiqueta">Inscrito</span>
                </p>
              ) : (
                <form action={participar}>
                  <input type="hidden" name="desafio" value={d.id} />
                  <button className="secundario">Participar</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      <h2>Indicação</h2>
      <p>
        Seu código: <code>{codigo as string}</code>. Quando alguém informa esse código e assina um plano mensal ou anual, você recebe 300 coins.
      </p>
      {!indicacao && (
        <form action={informarIndicacao} className="linha">
          <label>
            Alguém indicou você? Código
            <input name="codigo" maxLength={6} required autoComplete="off" style={{ textTransform: "uppercase" }} />
          </label>
          <button className="secundario">Informar</button>
        </form>
      )}

      <h2>Extrato</h2>
      {(extrato ?? []).length === 0 && <p className="suave">Nenhum lançamento ainda.</p>}
      <table>
        <tbody>
          {((extrato ?? []) as (Lancamento & { id: number; criado_em: string; expira_em: string | null })[]).map((l) => (
            <tr key={l.id}>
              <td>{new Date(l.criado_em).toLocaleDateString("pt-BR")}</td>
              <td>
                {descreverLancamento(l)}
                {l.valor > 0 && l.expira_em && <span className="suave"> · vence em {new Date(l.expira_em).toLocaleDateString("pt-BR")}</span>}
              </td>
              <td style={{ textAlign: "right" }}>{l.valor > 0 ? `+${l.valor}` : l.valor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
