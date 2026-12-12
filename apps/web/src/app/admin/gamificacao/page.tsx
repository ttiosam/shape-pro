import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { core, engajamento, exigirPapel, loja } from "@/lib/dados";
import { custoReferencia, descreverBeneficio, descreverLancamento, NOMES_TIPO_RECOMPENSA, type Lancamento, type TipoRecompensa } from "@/lib/gamificacao";
import { reais } from "@/lib/pagamentos/gateway";

export const dynamic = "force-dynamic";

const BASE = "/admin/gamificacao";
const voltar = (q: string): never => redirect(`${BASE}?${q}`);
const falhou = (e: { message: string } | null) => {
  if (e) voltar(`erro=${encodeURIComponent(e.message)}`);
};
const n = (f: FormData, k: string) => Number(String(f.get(k) ?? "").replace(",", "."));
const textoOuNulo = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

interface Config {
  teto_mensal_coins: number;
  validade_meses: number;
  meta_semanal: number;
  duracao_minima_min: number;
  custo_coin_centavos: number;
}
interface Regra {
  evento: string;
  nome: string;
  coins: number;
  xp: number;
  limite_diario: number | null;
  conta_no_teto: boolean;
  ativo: boolean;
}

async function salvarConfig(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await engajamento())
    .from("config_gamificacao")
    .update({
      teto_mensal_coins: n(f, "teto_mensal_coins"),
      validade_meses: n(f, "validade_meses"),
      meta_semanal: n(f, "meta_semanal"),
      duracao_minima_min: n(f, "duracao_minima_min"),
      custo_coin_centavos: n(f, "custo_coin_centavos"),
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", 1);
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Regras gerais salvas.");
}

async function salvarRegra(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const limite = String(f.get("limite_diario") ?? "").trim();
  const { error } = await (await engajamento())
    .from("regra_pontos")
    .update({ coins: n(f, "coins"), xp: n(f, "xp"), limite_diario: limite ? Number(limite) : null, ativo: f.get("ativo") === "on" })
    .eq("evento", String(f.get("evento")));
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Pontuação salva.");
}

async function criarDesafio(f: FormData) {
  "use server";
  const u = await exigirPapel("admin");
  const { error } = await (await engajamento()).from("desafio").insert({
    titulo: String(f.get("titulo") ?? "").trim(),
    descricao: textoOuNulo(f, "descricao"),
    meta_treinos: n(f, "meta_treinos"),
    coins: n(f, "coins"),
    xp: n(f, "xp"),
    inicio: String(f.get("inicio")),
    fim: String(f.get("fim")),
    criado_por: u.id,
  });
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Desafio criado.");
}

async function alternarDesafio(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await engajamento()).from("desafio").update({ ativo: f.get("ativo") === "true" }).eq("id", String(f.get("id")));
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Desafio atualizado.");
}

async function salvarRecompensa(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const tipo = String(f.get("tipo")) as TipoRecompensa;
  const valorBruto = String(f.get("valor") ?? "").trim();
  const valor = !valorBruto ? null : tipo === "valor_fixo" ? Math.round(Number(valorBruto.replace(",", ".")) * 100) : Number(valorBruto.replace(",", "."));
  const estoque = String(f.get("estoque") ?? "").trim();
  const dados = {
    nome: String(f.get("nome") ?? "").trim(),
    descricao: textoOuNulo(f, "descricao"),
    tipo,
    valor: tipo === "desconto_pct" || tipo === "valor_fixo" ? valor : null,
    custo_coins: n(f, "custo_coins"),
    estoque: estoque ? Number(estoque) : null,
    validade_cupom_dias: n(f, "validade_cupom_dias") || 30,
    loja_id: textoOuNulo(f, "loja_id"),
    ativa: f.get("ativa") === "on",
  };
  const id = String(f.get("id") ?? "");
  const db = await loja();
  const { error } = id ? await db.from("recompensa").update(dados).eq("id", id) : await db.from("recompensa").insert(dados);
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Recompensa salva.");
}

async function bloquear(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await engajamento()).rpc("bloquear_pontos", {
    p_usuario: String(f.get("usuario")),
    p_motivo: String(f.get("motivo") ?? "Revisão"),
    p_bloquear: f.get("bloquear") === "true",
  });
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Situação do usuário atualizada.");
}

async function estornar(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const usuario = String(f.get("usuario"));
  const { error } = await (await engajamento()).rpc("estornar_lancamento", { p_id: Number(f.get("id")), p_motivo: String(f.get("motivo") ?? "") });
  if (error) voltar(`usuario=${usuario}&erro=${encodeURIComponent(error.message)}`);
  revalidatePath(BASE);
  voltar(`usuario=${usuario}&ok=Lançamento estornado.`);
}

async function criarLoja(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await core()).from("loja").insert({
    nome: String(f.get("nome") ?? "").trim(),
    cidade: textoOuNulo(f, "cidade"),
    uf: textoOuNulo(f, "uf")?.toUpperCase() ?? null,
  });
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Loja cadastrada.");
}

async function vincularAtendente(f: FormData) {
  "use server";
  await exigirPapel("admin");
  const db = await core();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const { data: u } = await db.from("usuario").select("id, papel").eq("email", email).maybeSingle();
  if (!u) voltar("erro=Nenhuma conta com esse e-mail.");
  if (u!.papel !== "atendente") {
    const { error } = await db.rpc("definir_papel", { p_usuario: u!.id, p_papel: "atendente" });
    falhou(error);
  }
  const { error } = await db.from("atendente_loja").upsert({ usuario_id: u!.id, loja_id: String(f.get("loja")) });
  falhou(error);
  revalidatePath(BASE);
  voltar("ok=Atendente vinculado à loja.");
}

interface Suspeito {
  usuario_id: string;
  nome: string;
  coins_mes: number;
  treinos_curtos_30d: number;
  treinos_30d: number;
  resgates_30d: number;
  bloqueado: boolean;
}

export default async function Gamificacao({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string; usuario?: string }> }) {
  const { erro, ok, usuario } = await searchParams;
  const eng = await engajamento();
  const lj = await loja();
  const [{ data: config }, { data: regras }, { data: desafios }, { data: recompensas }, { data: suspeitos }, { data: resumo }, { data: lojas }, { data: extrato }] =
    await Promise.all([
      eng.from("config_gamificacao").select("*").eq("id", 1).single(),
      eng.from("regra_pontos").select("*").order("coins"),
      eng.from("desafio").select("*").order("fim", { ascending: false }).limit(20),
      lj.from("recompensa").select("*").order("custo_coins"),
      eng.rpc("revisao_antifraude"),
      eng.rpc("resumo_coins", { p_meses: 6 }),
      (await core()).from("loja").select("id, nome, cidade, uf").order("nome"),
      usuario
        ? eng.from("ledger_coins").select("id, origem, evento, valor, observacao, criado_em, estorna_id").eq("usuario_id", usuario).order("criado_em", { ascending: false }).limit(50)
        : Promise.resolve({ data: null }),
    ]);
  const c = config as Config;
  const listaLojas = (lojas ?? []) as { id: string; nome: string; cidade: string | null; uf: string | null }[];
  const estornados = new Set(((extrato ?? []) as { estorna_id: number | null }[]).map((l) => l.estorna_id).filter(Boolean));

  return (
    <main>
      <h1>Gamificação e loja</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}

      <h2>Coins por mês</h2>
      <table>
        <thead>
          <tr>
            <th>Mês</th>
            <th>Emitidos</th>
            <th>Resgatados</th>
            <th>Vencidos</th>
            <th>Custo de referência dos resgates</th>
          </tr>
        </thead>
        <tbody>
          {((resumo ?? []) as { mes: string; emitidos: number; resgatados: number; expirados: number; custo_resgates_centavos: number }[]).map((m) => (
            <tr key={m.mes}>
              <td>{m.mes}</td>
              <td>{m.emitidos}</td>
              <td>{m.resgatados}</td>
              <td>{m.expirados}</td>
              <td>{reais(Number(m.custo_resgates_centavos))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Revisão antifraude</h2>
      <p className="suave">
        Aparecem aqui clientes no teto do mês, com 5 ou mais treinos abaixo da duração mínima, com 5 ou mais resgates em 30 dias, ou bloqueados.
      </p>
      {(suspeitos ?? []).length === 0 && <p className="suave">Nada para revisar.</p>}
      <table>
        <tbody>
          {((suspeitos ?? []) as Suspeito[]).map((s) => (
            <tr key={s.usuario_id}>
              <td>
                <a href={`${BASE}?usuario=${s.usuario_id}#extrato`}>{s.nome}</a>
              </td>
              <td>{s.coins_mes} coins no mês</td>
              <td>
                {s.treinos_curtos_30d} curtos de {s.treinos_30d} treinos
              </td>
              <td>{s.resgates_30d} resgates</td>
              <td>
                <form action={bloquear} className="linha">
                  <input type="hidden" name="usuario" value={s.usuario_id} />
                  <input type="hidden" name="bloquear" value={String(!s.bloqueado)} />
                  {!s.bloqueado && <input name="motivo" placeholder="Motivo" required minLength={5} />}
                  <button className="secundario">{s.bloqueado ? "Desbloquear" : "Bloquear pontos"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {usuario && (
        <section id="extrato">
          <h3>Extrato do cliente</h3>
          <table>
            <tbody>
              {((extrato ?? []) as (Lancamento & { id: number; criado_em: string })[]).map((l) => (
                <tr key={l.id}>
                  <td>{new Date(l.criado_em).toLocaleString("pt-BR")}</td>
                  <td>{descreverLancamento(l)}</td>
                  <td>{l.valor}</td>
                  <td>
                    {l.origem === "evento" && !estornados.has(l.id) && (
                      <form action={estornar} className="linha">
                        <input type="hidden" name="usuario" value={usuario} />
                        <input type="hidden" name="id" value={l.id} />
                        <input name="motivo" placeholder="Motivo do estorno" required minLength={5} />
                        <button className="secundario">Estornar</button>
                      </form>
                    )}
                    {estornados.has(l.id) && <span className="etiqueta">Estornado</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <h2>Regras gerais</h2>
      <form action={salvarConfig} className="cartao formulario" style={{ maxWidth: 560 }}>
        <label>
          Teto mensal de coins por cliente (indicação fica fora)
          <input name="teto_mensal_coins" type="number" min={0} defaultValue={c.teto_mensal_coins} required />
        </label>
        <label>
          Validade dos coins (meses)
          <input name="validade_meses" type="number" min={1} max={60} defaultValue={c.validade_meses} required />
        </label>
        <label>
          Meta de treinos por semana (bônus semanal)
          <input name="meta_semanal" type="number" min={1} max={7} defaultValue={c.meta_semanal} required />
        </label>
        <label>
          Duração mínima de um treino para pontuar (min)
          <input name="duracao_minima_min" type="number" min={0} max={180} defaultValue={c.duracao_minima_min} required />
        </label>
        <label>
          Custo de referência de 1 coin (centavos)
          <input name="custo_coin_centavos" type="number" step="0.01" min={0.01} defaultValue={Number(c.custo_coin_centavos)} required />
        </label>
        <button>Salvar</button>
      </form>

      <h2>Pontuação por ação</h2>
      <p className="suave">Só ações de constância. A lista é fechada: resultado corporal e dado médico nunca pontuam.</p>
      {((regras ?? []) as Regra[]).map((r) => (
        <form key={r.evento} action={salvarRegra} className="linha cartao">
          <input type="hidden" name="evento" value={r.evento} />
          <strong style={{ minWidth: 220 }}>{r.nome}</strong>
          <label>
            Coins
            <input name="coins" type="number" min={0} defaultValue={r.coins} style={{ width: 80 }} />
          </label>
          <label>
            XP
            <input name="xp" type="number" min={0} defaultValue={r.xp} style={{ width: 80 }} />
          </label>
          <label>
            Limite por dia
            <input name="limite_diario" type="number" min={1} defaultValue={r.limite_diario ?? ""} style={{ width: 70 }} />
          </label>
          <label className="check">
            <input type="checkbox" name="ativo" defaultChecked={r.ativo} /> Ativa
          </label>
          <button className="secundario">Salvar</button>
        </form>
      ))}

      <h2>Desafios</h2>
      <form action={criarDesafio} className="cartao formulario" style={{ maxWidth: 560 }}>
        <label>
          Título
          <input name="titulo" required minLength={3} maxLength={80} />
        </label>
        <label>
          Descrição
          <textarea name="descricao" maxLength={500} rows={2} />
        </label>
        <label>
          Treinos no período (dias distintos)
          <input name="meta_treinos" type="number" min={1} max={100} defaultValue={12} required />
        </label>
        <div className="linha">
          <label>
            Coins
            <input name="coins" type="number" min={0} max={1000} defaultValue={50} required />
          </label>
          <label>
            XP
            <input name="xp" type="number" min={0} max={1000} defaultValue={50} required />
          </label>
        </div>
        <div className="linha">
          <label>
            Início
            <input name="inicio" type="date" required />
          </label>
          <label>
            Fim
            <input name="fim" type="date" required />
          </label>
        </div>
        <button>Criar desafio</button>
      </form>
      <table>
        <tbody>
          {((desafios ?? []) as { id: string; titulo: string; meta_treinos: number; coins: number; inicio: string; fim: string; ativo: boolean }[]).map((d) => (
            <tr key={d.id}>
              <td>{d.titulo}</td>
              <td>
                {d.meta_treinos} treinos · {d.coins} coins
              </td>
              <td>
                {d.inicio} a {d.fim}
              </td>
              <td>
                <form action={alternarDesafio}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="ativo" value={String(!d.ativo)} />
                  <button className="secundario">{d.ativo ? "Desativar" : "Reativar"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Recompensas</h2>
      <p className="suave">Custo de referência: {reais(Number(c.custo_coin_centavos))} por coin. Valor em reais só para desconto em reais.</p>
      {[...((recompensas ?? []) as Record<string, unknown>[]), null].map((r) => (
        <form key={(r?.id as string) ?? "nova"} action={salvarRecompensa} className="cartao formulario" style={{ maxWidth: 560 }}>
          <h3>
            {r
              ? `${r.nome as string} · ${descreverBeneficio(r.tipo as TipoRecompensa, r.valor as number | null)} · custa ${reais(custoReferencia(r.custo_coins as number, Number(c.custo_coin_centavos)))}`
              : "Nova recompensa"}
          </h3>
          {r && <input type="hidden" name="id" value={r.id as string} />}
          <label>
            Nome
            <input name="nome" defaultValue={(r?.nome as string) ?? ""} required minLength={3} maxLength={80} />
          </label>
          <label>
            Descrição
            <input name="descricao" defaultValue={(r?.descricao as string) ?? ""} maxLength={500} />
          </label>
          <div className="linha">
            <label>
              Tipo
              <select name="tipo" defaultValue={(r?.tipo as string) ?? "desconto_pct"}>
                {Object.entries(NOMES_TIPO_RECOMPENSA).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Valor (% ou R$)
              <input
                name="valor"
                inputMode="decimal"
                defaultValue={r?.valor == null ? "" : r.tipo === "valor_fixo" ? String(Number(r.valor) / 100) : String(Number(r.valor))}
                style={{ width: 90 }}
              />
            </label>
          </div>
          <div className="linha">
            <label>
              Custo em coins
              <input name="custo_coins" type="number" min={1} defaultValue={(r?.custo_coins as number) ?? 100} required style={{ width: 90 }} />
            </label>
            <label>
              Estoque (vazio = sem limite)
              <input name="estoque" type="number" min={0} defaultValue={(r?.estoque as number | null) ?? ""} style={{ width: 90 }} />
            </label>
            <label>
              Validade do cupom (dias)
              <input name="validade_cupom_dias" type="number" min={1} max={180} defaultValue={(r?.validade_cupom_dias as number) ?? 30} style={{ width: 90 }} />
            </label>
          </div>
          <label>
            Loja
            <select name="loja_id" defaultValue={(r?.loja_id as string) ?? ""}>
              <option value="">Todas as lojas</option>
              {listaLojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" name="ativa" defaultChecked={r ? (r.ativa as boolean) : true} /> Disponível no catálogo
          </label>
          <button>{r ? "Salvar" : "Criar recompensa"}</button>
        </form>
      ))}

      <h2>Lojas e atendentes</h2>
      <ul>
        {listaLojas.map((l) => (
          <li key={l.id}>
            {l.nome}
            {l.cidade && ` · ${l.cidade}/${l.uf ?? ""}`}
          </li>
        ))}
      </ul>
      <div className="grade">
        <form action={criarLoja} className="cartao formulario">
          <h3>Nova loja</h3>
          <label>
            Nome
            <input name="nome" required />
          </label>
          <label>
            Cidade
            <input name="cidade" />
          </label>
          <label>
            UF
            <input name="uf" maxLength={2} style={{ width: 60 }} />
          </label>
          <button>Cadastrar</button>
        </form>
        {listaLojas.length > 0 && (
          <form action={vincularAtendente} className="cartao formulario">
            <h3>Vincular atendente</h3>
            <p className="suave">A pessoa cria a conta no app; aqui ela vira atendente da loja.</p>
            <label>
              E-mail da conta
              <input name="email" type="email" required />
            </label>
            <label>
              Loja
              <select name="loja">
                {listaLojas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
            <button>Vincular</button>
          </form>
        )}
      </div>
    </main>
  );
}
