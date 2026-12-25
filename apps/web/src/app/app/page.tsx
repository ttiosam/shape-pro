import Link from "next/link";
import { ehResponsavelTecnico, engajamento, loja, planoAtivo, saude, usuarioAtual, type Usuario } from "@/lib/dados";
import { NOMES_PAPEL } from "@/lib/regras";
import { progressoNivel } from "@/lib/gamificacao";
import { fraseDaSemana, passosDoComeco, saudacao, semanaAtual, type Painel } from "@/lib/painel";
import { treinoDoDia } from "@/lib/treino";
import { andamentoCiclo, textoReavaliacao, type Ciclo } from "@/lib/ciclo";
import { Avatar } from "@/components/Avatar";
import { EnviarFotoPendente } from "@/components/EnviarFotoPendente";
import { CartaoPost, type PostDoFeed } from "@/components/CartaoPost";
import { BannerTemporada } from "@/components/Temporada";
import type { Temporada } from "@/lib/temporadas";
import { programaAtual } from "./treino/dados";

export const dynamic = "force-dynamic";

function horaDeBrasilia(): number {
  return Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
}

function Saudacao({ usuario, naoLidas, subtitulo }: { usuario: Usuario; naoLidas: number; subtitulo: string }) {
  return (
    <div className="saudacao">
      <Link href="/app/perfil" aria-label="Meu perfil">
        <Avatar nome={usuario.nome} path={usuario.avatar_path} tamanho={56} />
      </Link>
      <div style={{ flex: 1 }}>
        <span className="suave">
          {saudacao(horaDeBrasilia())}, {usuario.nome.split(" ")[0]}
        </span>
        <strong className="saudacao-frase">{subtitulo}</strong>
      </div>
      <Link href="/app/notificacoes" className="botao-icone claro" aria-label={`Notificações${naoLidas ? `, ${naoLidas} não lidas` : ""}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 16V11a6 6 0 0112 0v5l2 2H4z" />
          <path d="M10 21h4" />
        </svg>
        {naoLidas > 0 && <span className="bolinha">{naoLidas > 9 ? "9+" : naoLidas}</span>}
      </Link>
    </div>
  );
}

/** Atalhos de cada papel (profissional, atendente, admin...) que não têm barra própria. */
function Atalhos({ usuario, rt }: { usuario: Usuario; rt: boolean }) {
  const c = usuario.papel === "cliente";
  const itens: [boolean, string, string][] = [
    [c, "/app/treino", "Meu treino"],
    [c, "/app/agenda", "Agenda"],
    [c, "/app/chat", "Mensagens"],
    [c, "/app/conquistas", "Conquistas e desafios"],
    [c, "/app/loja", "Loja e cartão de membro"],
    [c, "/app/avaliacoes", "Minhas avaliações"],
    [c, "/app/anamneses", "Minhas anamneses"],
    [c, "/app/pagamentos", "Plano e pagamentos"],
    [usuario.papel === "atendente", "/atendente", "Caixa: cupons e cartão de membro"],
    [usuario.papel === "nutricionista", "/nutri", "Meus pacientes"],
    [usuario.papel === "profissional", "/pro", "Meus alunos e avaliações"],
    [usuario.papel === "admin" || rt, "/tecnico/protocolos", "Protocolos e tabelas"],
    [usuario.papel === "admin", "/admin", "Painel do administrador"],
    [usuario.papel === "admin", "/admin/comunidades", "Comunidades e denúncias"],
    [true, "/app/privacidade", "Privacidade e consentimentos"],
    [c, "/app/profissional", "Sou profissional de Educação Física"],
  ];
  return (
    <section>
      <h2>Tudo no Meu Shape</h2>
      <div className="grade-atalhos">
        {itens
          .filter(([mostrar]) => mostrar)
          .map(([, href, nome]) => (
            <Link key={href} href={href} className="atalho">
              {nome}
            </Link>
          ))}
      </div>
    </section>
  );
}

export default async function Inicio({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const usuario = await usuarioAtual();
  const eng = await engajamento();
  const [{ count: naoLidas }, rt, feed] = await Promise.all([
    eng.from("notificacao").select("id", { count: "exact", head: true }).is("lida_em", null),
    ehResponsavelTecnico(),
    eng.rpc("feed", { p_limite: 1 }),
  ]);
  const ultimoPost = ((feed.data ?? []) as PostDoFeed[])[0];

  if (usuario.papel !== "cliente") {
    return (
      <main>
        {erro === "sem-permissao" && <p className="erro">Você não tem acesso a essa área.</p>}
        <EnviarFotoPendente usuarioId={usuario.id} temFoto={!!usuario.avatar_path} />
        <Saudacao usuario={usuario} naoLidas={naoLidas ?? 0} subtitulo={NOMES_PAPEL[usuario.papel] ?? ""} />
        <Atalhos usuario={usuario} rt={rt} />
      </main>
    );
  }

  const db = await saude();
  const [{ data: painelBruto }, plano, programa, { data: hist }, { data: cicloR }, { data: temporada }] = await Promise.all([
    eng.rpc("meu_painel"),
    planoAtivo(),
    programaAtual(),
    db.rpc("historico_execucoes", { p_limite: 1 }),
    db.rpc("ciclo_atual"),
    (await loja()).rpc("ver_temporada"),
  ]);
  const ciclo = cicloR as Ciclo | null;
  const andamento = ciclo ? andamentoCiclo(ciclo, painelBruto ? (painelBruto as Painel).hoje : new Date().toISOString().slice(0, 10)) : null;
  const painel = painelBruto as Painel;
  const semana = semanaAtual(painel.hoje, painel.dias_treinados);
  const nivel = progressoNivel(painel.xp, painel.niveis);
  const ultimo = ((hist ?? []) as { treino_id: string }[])[0];
  const sugerido = programa ? treinoDoDia(programa.treinos, new Date(), ultimo?.treino_id) : null;
  const passos = passosDoComeco({
    tem_foto: !!usuario.avatar_path,
    tem_anamnese: painel.tem_anamnese,
    tem_avaliacao: painel.tem_avaliacao,
    tem_treino: painel.total_treinos > 0,
  });
  const feitos = passos.filter((p) => p.feito).length;
  const proximo = passos.find((p) => !p.feito);
  const pctMeta = Math.min(1, painel.treinos_semana / painel.meta_semanal);
  const circ = 2 * Math.PI * 18;

  return (
    <main className="inicio">
      {erro === "sem-permissao" && <p className="erro">Você não tem acesso a essa área.</p>}
      <EnviarFotoPendente usuarioId={usuario.id} temFoto={!!usuario.avatar_path} />
      <Saudacao
        usuario={usuario}
        naoLidas={naoLidas ?? 0}
        subtitulo={painel.semanas_seguidas > 0 ? "Bora manter a sequência?" : "Pronto para evoluir hoje?"}
      />

      {temporada && <BannerTemporada t={temporada as Temporada} />}

      <div className="dupla">
        <div className="cartao-cor azul sequencia">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z" />
          </svg>
          <div>
            <span className="numero-grande">
              {painel.semanas_seguidas} {painel.semanas_seguidas === 1 ? "semana" : "semanas"}
            </span>
            <span className="rotulo">seguidas na meta</span>
          </div>
        </div>
        <div className="cartao-cor marinho sequencia">
          <svg width="44" height="44" viewBox="0 0 44 44" role="img" aria-label={`${painel.treinos_semana} de ${painel.meta_semanal} treinos na semana`}>
            <circle cx="22" cy="22" r="18" fill="none" stroke="var(--cor-superficie-2)" strokeWidth="6" />
            <circle
              cx="22" cy="22" r="18" fill="none" stroke="var(--cor-destaque)" strokeWidth="6" strokeLinecap="round"
              strokeDasharray={`${circ * pctMeta} ${circ}`} transform="rotate(-90 22 22)"
            />
          </svg>
          <div>
            <span className="numero-grande">
              {painel.treinos_semana} de {painel.meta_semanal}
            </span>
            <span className="rotulo suave">treinos na semana</span>
          </div>
        </div>
      </div>
      <p className="suave frase-semana">{fraseDaSemana(painel.treinos_semana, painel.meta_semanal, painel.semanas_seguidas)}</p>

      <ol className="semana" aria-label="Sua semana">
        {semana.map((d) => (
          <li key={d.data} className={`${d.hoje ? "hoje" : ""} ${d.feito ? "feito" : ""}`}>
            <strong>{d.dia}</strong>
            <span>{d.sigla}</span>
            {d.feito && <span aria-label="treinou">✓</span>}
          </li>
        ))}
      </ol>

      {proximo && (
        <section className="cartao-cor azul comeco">
          <div className="linha" style={{ justifyContent: "space-between" }}>
            <strong className="titulo-cartao">Seu começo no Meu Shape</strong>
            <span>
              {feitos} de {passos.length}
            </span>
          </div>
          <div className="barra">
            <div style={{ width: `${(feitos / passos.length) * 100}%` }} />
          </div>
          <ul className="passos">
            {passos.map((p) => (
              <li key={p.chave} className={p.feito ? "feito" : ""}>
                <span className="marca-passo" aria-hidden="true">{p.feito ? "✓" : ""}</span>
                {p.titulo}
                {p.feito && <span className="sr"> (feito)</span>}
              </li>
            ))}
          </ul>
          <Link className="botao escuro" href={proximo.acao.href}>
            {proximo.acao.texto}
          </Link>
        </section>
      )}

      {sugerido ? (
        <Link href={`/app/treino/${sugerido.id}`} className="cartao-cor branco treino-hoje">
          <span className="icone-quadrado" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M3 10v4M21 10v4M6 7v10M18 7v10M6 12h12" />
            </svg>
          </span>
          <span style={{ flex: 1 }}>
            <span className="rotulo">Treino de hoje</span>
            <strong className="titulo-cartao">{sugerido.nome}</strong>
            <span className="rotulo">{sugerido.exercicios.length} exercícios</span>
          </span>
          <span className="play" aria-hidden="true">▶</span>
        </Link>
      ) : (
        <section className="cartao">
          <strong>Seu treino aparece aqui</strong>
          <p className="suave" style={{ margin: "4px 0 0" }}>
            O profissional monta o seu programa depois da avaliação física.
            {!plano && (
              <>
                {" "}
                <Link href="/app/planos">Veja os planos</Link>.
              </>
            )}
          </p>
        </section>
      )}

      {ciclo && andamento && (
        <Link href="/app/avaliacoes" className="cartao mini">
          <span className="linha" style={{ justifyContent: "space-between" }}>
            <span className="suave">Seu ciclo</span>
            <span className="suave pequeno">{textoReavaliacao(andamento.faltam)}</span>
          </span>
          <span className="barra fina">
            <span style={{ width: `${andamento.fracao * 100}%` }} />
          </span>
          <span className="suave pequeno">
            {ciclo.treinos_desde} {ciclo.treinos_desde === 1 ? "treino" : "treinos"} desde a avaliação
            {ciclo.metas.length > 0 ? ` · ${ciclo.metas.length} ${ciclo.metas.length === 1 ? "meta combinada" : "metas combinadas"}` : ""}
          </span>
        </Link>
      )}

      <div className="dupla">
        <Link href="/app/conquistas" className="cartao mini">
          <span className="suave">Nível {nivel.atual.nome}</span>
          <span className="numero-grande">{painel.xp} XP</span>
          <span className="barra fina">
            <span style={{ width: `${nivel.fracao * 100}%` }} />
          </span>
          <span className="suave pequeno">
            {nivel.proximo ? `Faltam ${nivel.falta} para ${nivel.proximo.nome}` : "Nível máximo!"}
          </span>
        </Link>
        <Link href="/app/loja" className="cartao mini">
          <span className="suave">Coins</span>
          <span className="numero-grande">{painel.saldo}</span>
          <span className="suave pequeno">Troque na loja por descontos e brindes</span>
        </Link>
      </div>

      <section>
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <h2>Comunidade</h2>
          <Link href="/app/comunidade" className="pilula">Ver tudo →</Link>
        </div>
        {ultimoPost ? (
          <CartaoPost post={ultimoPost} eu={usuario.id} compacto />
        ) : (
          <Link href="/app/comunidade" className="cartao mini">
            <strong>Comemore com quem treina com você</strong>
            <span className="suave">Poste sua primeira conquista e entre nas comunidades.</span>
          </Link>
        )}
      </section>

      <Atalhos usuario={usuario} rt={rt} />
    </main>
  );
}
