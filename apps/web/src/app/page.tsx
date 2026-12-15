import Link from "next/link";
import { planosAtivos } from "@/lib/dados";
import { economiaAnual, formatarCentavos } from "@/lib/regras";

export const dynamic = "force-dynamic";

export default async function Inicio() {
  const planos = await planosAtivos();
  const avulsa = planos.find((p) => p.codigo === "avulsa");
  return (
    <main className="boas-vindas">
      <section className="hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-branco.png" alt="Meu Shape" className="hero-logo" width={240} height={201} />
        <ol className="passos-hero">
          <li><span>1</span><strong>Avalie</strong><small>na loja, com profissional CREF</small></li>
          <li><span>2</span><strong>Treine</strong><small>plano feito para você, até offline</small></li>
          <li><span>3</span><strong>Mostre</strong><small>cada conquista na comunidade</small></li>
        </ol>
      </section>
      <h1 className="titulo-hero">Não importa o esporte. O objetivo é evoluir.</h1>
      <p className="suave" style={{ fontSize: "1.05rem" }}>
        Treino prescrito, meta semanal, níveis, coins e uma comunidade que comemora com você. Seu progresso
        vira um card pronto para os Stories.
      </p>
      <p className="acoes-hero">
        <Link className="botao" href="/cadastro">
          Criar minha conta
        </Link>
        <Link className="botao secundario" href="/entrar">
          Já tenho conta
        </Link>
      </p>

      <h2>Planos</h2>
      <div className="grade">
        {planos.map((p) => (
          <article key={p.id} className={`cartao ${p.codigo === "performance" ? "destaque" : ""}`}>
            <h3>{p.nome}</h3>
            <p className="suave">{p.descricao}</p>
            {p.preco_avulso_centavos != null && (
              <p className="preco">{formatarCentavos(p.preco_avulso_centavos)}</p>
            )}
            {p.preco_mensal_centavos != null && (
              <p className="preco">
                {formatarCentavos(p.preco_mensal_centavos)}
                <span className="suave"> /mês</span>
              </p>
            )}
            {p.preco_mensal_centavos != null && p.preco_anual_mensal_centavos != null && (
              <p>
                ou {formatarCentavos(p.preco_anual_mensal_centavos)}/mês no plano anual (economia
                de{" "}
                {formatarCentavos(
                  economiaAnual(p.preco_mensal_centavos, p.preco_anual_mensal_centavos),
                )}{" "}
                por ano)
              </p>
            )}
          </article>
        ))}
      </div>
      {avulsa?.preco_avulso_centavos != null && (
        <p className="suave">
          Fez a avaliação avulsa? Os {formatarCentavos(avulsa.preco_avulso_centavos)} viram crédito
          se você assinar um plano em até {avulsa.dias_acesso_avulso ?? 30} dias.
        </p>
      )}
    </main>
  );
}
