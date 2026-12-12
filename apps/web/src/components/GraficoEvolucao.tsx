"use client";

import { useState } from "react";
import type { Serie } from "@/lib/resumo";

const L = 400;
const A = 190;
const M = { topo: 16, dir: 56, base: 28, esq: 44 };

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" });

/** Escala "boa" para o eixo y: 4 marcas com passo arredondado, sem forçar o zero. */
function escala(min: number, max: number) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const bruto = (max - min) / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto)!;
  const ini = Math.floor(min / passo) * passo;
  const fim = Math.ceil(max / passo) * passo;
  const marcas: number[] = [];
  for (let v = ini; v <= fim + passo / 2; v += passo) marcas.push(Number(v.toFixed(6)));
  return { ini, fim, marcas };
}

/**
 * Uma série por gráfico (pequenos múltiplos): linha de 2px, marcadores de 8px
 * com anel da cor do fundo, grade discreta, rótulo só no último valor, dica ao
 * passar o dedo/mouse e tabela com os valores.
 */
export function GraficoEvolucao({ serie }: { serie: Serie }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const ps = serie.pontos;
  const tempos = ps.map((p) => new Date(p.data).getTime());
  const t0 = Math.min(...tempos);
  const t1 = Math.max(...tempos);
  const { ini, fim, marcas } = escala(Math.min(...ps.map((p) => p.valor)), Math.max(...ps.map((p) => p.valor)));
  const x = (t: number) => M.esq + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (L - M.esq - M.dir);
  const y = (v: number) => M.topo + (1 - (v - ini) / (fim - ini)) * (A - M.topo - M.base);
  const xy = ps.map((p, i) => ({ x: x(tempos[i]!), y: y(p.valor), ...p }));
  const ultimo = xy[xy.length - 1]!;
  const sel = ativo != null ? xy[ativo]! : null;
  const unidade = serie.unidade ? ` ${serie.unidade}` : "";

  function aoMover(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * L;
    let melhor = 0;
    xy.forEach((p, i) => {
      if (Math.abs(p.x - px) < Math.abs(xy[melhor]!.x - px)) melhor = i;
    });
    setAtivo(melhor);
  }

  return (
    <figure className="cartao grafico" style={{ margin: 0 }}>
      <figcaption>
        <strong>{serie.rotulo}</strong>
        <span className="suave">{unidade}</span>
      </figcaption>
      <div style={{ position: "relative" }}>
        <svg
          viewBox={`0 0 ${L} ${A}`}
          width="100%"
          role="img"
          aria-label={`${serie.rotulo}: de ${fmt(ps[0]!.valor)} para ${fmt(ultimo.valor)}${unidade}`}
          onPointerMove={aoMover}
          onPointerLeave={() => setAtivo(null)}
          style={{ display: "block", touchAction: "pan-y" }}
        >
          {marcas.map((m) => (
            <g key={m}>
              <line x1={M.esq} x2={L - M.dir} y1={y(m)} y2={y(m)} stroke="var(--cor-borda)" strokeWidth={1} />
              <text x={M.esq - 6} y={y(m)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--cor-texto-suave)">
                {fmt(m)}
              </text>
            </g>
          ))}
          {xy.map((p, i) =>
            i === 0 || i === xy.length - 1 || xy.length <= 6 ? (
              <text key={`d${i}`} x={p.x} y={A - 8} textAnchor="middle" fontSize={11} fill="var(--cor-texto-suave)">
                {dataCurta(p.data)}
              </text>
            ) : null,
          )}
          {sel && <line x1={sel.x} x2={sel.x} y1={M.topo} y2={A - M.base} stroke="var(--cor-texto-suave)" strokeWidth={1} strokeDasharray="3 3" />}
          <polyline
            points={xy.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke="var(--cor-serie-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {xy.map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={ativo === i ? 6 : 4}
              fill="var(--cor-serie-1)"
              stroke="var(--cor-superficie)"
              strokeWidth={2}
            />
          ))}
          <text x={ultimo.x + 8} y={ultimo.y} dy="0.32em" fontSize={12} fill="var(--cor-texto)">
            {fmt(ultimo.valor)}
          </text>
        </svg>
        {sel && (
          <div
            role="status"
            className="dica-grafico"
            style={{
              position: "absolute",
              top: 0,
              left: `${(sel.x / L) * 100}%`,
              transform: sel.x > L / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)",
            }}
          >
            {dataCurta(sel.data)}
            <br />
            <strong>
              {fmt(sel.valor)}
              {unidade}
            </strong>
          </div>
        )}
      </div>
      <details>
        <summary className="suave">Ver valores</summary>
        <table>
          <tbody>
            {ps.map((p) => (
              <tr key={p.data}>
                <td>{dataCurta(p.data)}</td>
                <td>
                  {fmt(p.valor)}
                  {unidade}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
