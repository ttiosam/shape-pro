"use client";

import { useState } from "react";
import { pontoDeEquilibrio, simularAvulsa, simularPlano, type ParametrosGerais, type ParametrosPlano } from "@/lib/margem";

export type PlanoBase = Omit<ParametrosPlano, never>;

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (f: number | null) => (f === null ? "–" : `${(f * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

function Campo({
  rotulo,
  valor,
  aoMudar,
  passo = 1,
  sufixo,
}: {
  rotulo: string;
  valor: number;
  aoMudar: (v: number) => void;
  passo?: number;
  sufixo?: string;
}) {
  return (
    <label>
      {rotulo}
      <span className="linha" style={{ gap: 4 }}>
        <input
          type="number"
          step={passo}
          min={0}
          value={Number.isFinite(valor) ? valor : 0}
          onChange={(e) => aoMudar(Number(e.target.value))}
          style={{ width: 110 }}
        />
        {sufixo && <span className="suave">{sufixo}</span>}
      </span>
    </label>
  );
}

export default function Simulador({
  planos: iniciais,
  avulsaCentavos,
  custoCoinCentavos,
}: {
  planos: PlanoBase[];
  avulsaCentavos: number;
  custoCoinCentavos: number;
}) {
  const [g, setG] = useState<ParametrosGerais>({
    taxaGatewayPct: 2.99,
    taxaGatewayFixaCentavos: 49,
    impostoPct: 6,
    custoHoraProfissionalCentavos: 6000,
    custoAppPorClienteCentavos: 200,
    custoCoinCentavos,
  });
  const [planos, setPlanos] = useState(iniciais);
  const [custoFixo, setCustoFixo] = useState(0);
  const [horasAvulsa, setHorasAvulsa] = useState(1);
  const mudaG = (k: keyof ParametrosGerais, fator = 1) => (v: number) => setG({ ...g, [k]: v * fator });
  const mudaP = (i: number, k: keyof ParametrosPlano, fator = 1) => (v: number) =>
    setPlanos(planos.map((p, j) => (j === i ? { ...p, [k]: v * fator } : p)));

  const resultados = planos.map((p) => simularPlano(p, g));
  const totalMes = resultados.reduce((s, r) => s + r.margemTotalMes, 0);
  const clientes = planos.reduce((s, p) => s + p.clientes, 0);
  const media = clientes > 0 ? totalMes / clientes : 0;
  const equilibrio = custoFixo > 0 ? pontoDeEquilibrio(media, custoFixo) : null;
  const av = simularAvulsa(avulsaCentavos, horasAvulsa, g);

  return (
    <>
      <h2>Parâmetros gerais</h2>
      <div className="cartao linha" style={{ alignItems: "flex-end" }}>
        <Campo rotulo="Taxa do gateway" valor={g.taxaGatewayPct} aoMudar={mudaG("taxaGatewayPct")} passo={0.01} sufixo="%" />
        <Campo rotulo="Taxa fixa por cobrança" valor={g.taxaGatewayFixaCentavos / 100} aoMudar={mudaG("taxaGatewayFixaCentavos", 100)} passo={0.01} sufixo="R$" />
        <Campo rotulo="Impostos sobre a receita" valor={g.impostoPct} aoMudar={mudaG("impostoPct")} passo={0.1} sufixo="%" />
        <Campo rotulo="Hora do profissional" valor={g.custoHoraProfissionalCentavos / 100} aoMudar={mudaG("custoHoraProfissionalCentavos", 100)} sufixo="R$" />
        <Campo rotulo="App por cliente/mês" valor={g.custoAppPorClienteCentavos / 100} aoMudar={mudaG("custoAppPorClienteCentavos", 100)} passo={0.1} sufixo="R$" />
        <Campo rotulo="Custo de 1 coin" valor={g.custoCoinCentavos / 100} aoMudar={mudaG("custoCoinCentavos", 100)} passo={0.01} sufixo="R$" />
      </div>

      {planos.map((p, i) => {
        const r = resultados[i]!;
        return (
          <section key={p.nome} className="cartao">
            <h2 style={{ marginTop: 0 }}>{p.nome}</h2>
            <div className="linha" style={{ alignItems: "flex-end" }}>
              <Campo rotulo="Mensal" valor={p.precoMensalCentavos / 100} aoMudar={mudaP(i, "precoMensalCentavos", 100)} sufixo="R$" />
              <Campo rotulo="Anual (por mês)" valor={p.precoAnualMensalCentavos / 100} aoMudar={mudaP(i, "precoAnualMensalCentavos", 100)} sufixo="R$" />
              <Campo rotulo="Clientes no anual" valor={Math.round(p.fracaoAnual * 100)} aoMudar={mudaP(i, "fracaoAnual", 0.01)} sufixo="%" />
              <Campo rotulo="Clientes" valor={p.clientes} aoMudar={mudaP(i, "clientes")} />
              <Campo rotulo="Horas de avaliação/ano" valor={p.horasAvaliacaoAno} aoMudar={mudaP(i, "horasAvaliacaoAno")} passo={0.5} />
              <Campo rotulo="Acompanhamento/mês" valor={p.minutosAcompanhamentoMes} aoMudar={mudaP(i, "minutosAcompanhamentoMes")} sufixo="min" />
              <Campo rotulo="Coins por mês" valor={p.coinsMes} aoMudar={mudaP(i, "coinsMes")} />
              <Campo rotulo="Coins resgatados" valor={Math.round(p.taxaResgate * 100)} aoMudar={mudaP(i, "taxaResgate", 0.01)} sufixo="%" />
              <Campo rotulo="Compras na loja/mês" valor={p.comprasLojaMesCentavos / 100} aoMudar={mudaP(i, "comprasLojaMesCentavos", 100)} sufixo="R$" />
              <Campo rotulo="Desconto de membro" valor={p.descontoMembroPct} aoMudar={mudaP(i, "descontoMembroPct")} passo={0.5} sufixo="%" />
            </div>
            <table>
              <tbody>
                <tr><td>Receita</td><td>{reais(r.receita)}</td></tr>
                <tr><td>Gateway</td><td>−{reais(r.gateway)}</td></tr>
                <tr><td>Impostos</td><td>−{reais(r.impostos)}</td></tr>
                <tr><td>Profissional (avaliações e acompanhamento)</td><td>−{reais(r.profissional)}</td></tr>
                <tr><td>App</td><td>−{reais(r.app)}</td></tr>
                <tr><td>Shape Coins resgatados</td><td>−{reais(r.coins)}</td></tr>
                <tr><td>Desconto de membro na loja</td><td>−{reais(r.descontoMembro)}</td></tr>
                <tr>
                  <td><strong>Margem por cliente</strong></td>
                  <td className={r.margem < 0 ? "erro" : undefined}>
                    <strong>{reais(r.margem)}</strong> ({pct(r.margemPct)})
                  </td>
                </tr>
                <tr><td>Margem do plano no mês</td><td>{reais(r.margemTotalMes)}</td></tr>
              </tbody>
            </table>
          </section>
        );
      })}

      <section className="cartao">
        <h2 style={{ marginTop: 0 }}>Avaliação avulsa</h2>
        <div className="linha" style={{ alignItems: "flex-end" }}>
          <Campo rotulo="Horas por avaliação" valor={horasAvulsa} aoMudar={setHorasAvulsa} passo={0.25} />
        </div>
        <p>
          Preço {reais(avulsaCentavos)}, custo {reais(av.custo)}, margem <strong>{reais(av.margem)}</strong> por avaliação.
        </p>
      </section>

      <section className="cartao">
        <h2 style={{ marginTop: 0 }}>Total</h2>
        <p>
          Margem mensal somando os planos: <strong>{reais(totalMes)}</strong> com {clientes} clientes ({reais(media)} por cliente em média).
        </p>
        <div className="linha" style={{ alignItems: "flex-end" }}>
          <Campo rotulo="Custos fixos do mês (equipe, aluguel)" valor={custoFixo / 100} aoMudar={(v) => setCustoFixo(v * 100)} sufixo="R$" />
        </div>
        {custoFixo > 0 && (
          <p>
            {equilibrio === null
              ? "Com a margem média atual, os planos não cobrem os custos fixos."
              : `Ponto de equilíbrio: ${equilibrio} clientes com a mesma distribuição entre planos.`}
          </p>
        )}
      </section>
    </>
  );
}
