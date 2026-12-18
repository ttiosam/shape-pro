import Link from "next/link";
import { andamentoCiclo, formatarValor, situacaoMeta, textoReavaliacao, type Ciclo } from "@/lib/ciclo";

const dataCurta = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("pt-BR", { timeZone: iso.length === 10 ? "UTC" : "America/Sao_Paulo" });

function hojeEmBrasilia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/**
 * Ciclo atual da avaliação física: de onde partiu, metas combinadas com o
 * profissional, treinos feitos desde então e quando é a reavaliação.
 * `visao` muda só os textos e links (aluno ou profissional).
 */
export function CicloAvaliacao({
  ciclo,
  medidas,
  visao,
  alunoId,
}: {
  ciclo: Ciclo;
  medidas?: { data: string; origem: string; valores: Record<string, number> } | null;
  visao: "aluno" | "pro";
  alunoId?: string;
}) {
  const and = andamentoCiclo(ciclo, hojeEmBrasilia());
  const loja = ciclo.loja ? `${ciclo.loja.nome}${ciclo.loja.cidade ? `, ${ciclo.loja.cidade}` : ""}` : null;

  return (
    <section className="cartao ciclo">
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>{visao === "aluno" ? "Seu ciclo" : "Ciclo atual"}</h2>
        <span className="etiqueta destaque">{textoReavaliacao(and.faltam)}</span>
      </div>
      <p className="suave pequeno" style={{ margin: "6px 0 10px" }}>
        Começou na avaliação de {dataCurta(ciclo.avaliacao.realizada_em)}
        {ciclo.avaliacao.profissional ? ` com ${ciclo.avaliacao.profissional}` : ""}
        {loja ? ` · ${loja}` : ""}. Reavaliação prevista para {dataCurta(ciclo.proxima_reavaliacao)}.
      </p>
      <span className="barra fina" role="img" aria-label={`${Math.round(and.fracao * 100)}% do ciclo`}>
        <span style={{ width: `${and.fracao * 100}%` }} />
      </span>

      <div className="trio">
        <div className="cartao mini">
          <span className="numero-grande">{ciclo.treinos_desde}</span>
          <span className="suave pequeno">treinos desde a avaliação</span>
        </div>
        <div className="cartao mini">
          <span className="numero-grande">{Math.max(0, and.faltam)}</span>
          <span className="suave pequeno">dias até a reavaliação</span>
        </div>
        <div className="cartao mini">
          <span className="numero-grande">{ciclo.metas.length}</span>
          <span className="suave pequeno">{ciclo.metas.length === 1 ? "meta no ciclo" : "metas no ciclo"}</span>
        </div>
      </div>

      {ciclo.metas.length > 0 ? (
        <>
          <h3>Metas combinadas</h3>
          <ul className="metas-ciclo">
            {ciclo.metas.map((m) => {
              const s = situacaoMeta(m, medidas?.valores[m.indicador]);
              return (
                <li key={m.ordem}>
                  <div className="linha" style={{ justifyContent: "space-between" }}>
                    <strong>{m.rotulo}</strong>
                    <span className="suave pequeno">até {dataCurta(m.prazo)}</span>
                  </div>
                  <span className="pequeno">
                    {s.inicial != null && <>Partida {formatarValor(s.inicial, m.unidade)} · </>}
                    Alvo {formatarValor(s.alvo, m.unidade)}
                    {s.atual != null && (
                      <>
                        {" "}
                        · Última medida {formatarValor(s.atual, m.unidade)}
                        {medidas?.origem === "online" ? " (enviada por você)" : ""}
                      </>
                    )}
                  </span>
                  {s.fracao != null && s.atual != null && (
                    <span className="barra fina" role="img" aria-label={`${Math.round(s.fracao * 100)}% do caminho até o alvo`}>
                      <span style={{ width: `${s.fracao * 100}%` }} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="suave pequeno">
            As metas servem para orientar o treino e a próxima avaliação. Elas não valem pontos: pontos vêm só da constância.
          </p>
        </>
      ) : (
        <p className="suave pequeno">
          {visao === "aluno"
            ? "Seu profissional ainda não definiu metas para este ciclo."
            : "Defina até 3 metas ligadas ao que foi medido nesta avaliação."}
        </p>
      )}

      {ciclo.programa ? (
        <p className="pequeno">
          Treino atual: <strong>{ciclo.programa.nome}</strong>
          {ciclo.programa.da_avaliacao ? (
            " · montado a partir desta avaliação"
          ) : (
            <span className="etiqueta alerta"> montado antes desta avaliação</span>
          )}
          {visao === "aluno" && (
            <>
              {" "}
              · <Link href="/app/treino">abrir</Link>
            </>
          )}
          {visao === "pro" && (
            <>
              {" "}
              · <Link href={`/pro/programas/${ciclo.programa.id}`}>abrir</Link>
            </>
          )}
        </p>
      ) : (
        <p className="suave pequeno">
          {visao === "aluno" ? "Seu treino aparece aqui quando o profissional publicar." : "Sem treino publicado neste ciclo."}
        </p>
      )}

      {visao === "aluno" && and.faltam <= 15 && (
        <Link className="botao" href="/app/agenda">
          Marcar minha reavaliação
        </Link>
      )}
      {visao === "pro" && alunoId && and.faltam <= 15 && (
        <Link className="botao secundario" href={`/pro/agenda?aluno=${alunoId}`}>
          Agendar reavaliação
        </Link>
      )}
    </section>
  );
}
