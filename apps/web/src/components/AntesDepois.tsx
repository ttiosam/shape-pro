"use client";

import { useMemo, useState } from "react";
import type { FotoComUrl } from "@/lib/resultados";

const VISTAS: Record<string, string> = {
  anterior: "Anterior",
  posterior: "Posterior",
  lateral_direita: "Lateral direita",
  lateral_esquerda: "Lateral esquerda",
};
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Antes e depois de uma vista, com controle deslizante. */
export function AntesDepois({ fotos }: { fotos: FotoComUrl[] }) {
  const vistas = useMemo(() => Object.keys(VISTAS).filter((v) => fotos.filter((f) => f.vista === v).length >= 2), [fotos]);
  const [vista, setVista] = useState(vistas[0] ?? "");
  const daVista = fotos.filter((f) => f.vista === vista);
  const [antes, setAntes] = useState(0);
  const [depois, setDepois] = useState(Math.max(0, daVista.length - 1));
  const [pos, setPos] = useState(50);

  if (vistas.length === 0) {
    return <p className="suave">O antes e depois aparece quando houver fotos da mesma vista em duas avaliações assinadas.</p>;
  }
  const a = daVista[Math.min(antes, daVista.length - 1)]!;
  const d = daVista[Math.min(depois, daVista.length - 1)]!;

  return (
    <div>
      <div className="linha" style={{ marginBottom: 8 }}>
        <select
          value={vista}
          onChange={(e) => {
            const n = fotos.filter((f) => f.vista === e.target.value).length;
            setVista(e.target.value);
            setAntes(0);
            setDepois(n - 1);
          }}
          aria-label="Vista"
        >
          {vistas.map((v) => (
            <option key={v} value={v}>
              {VISTAS[v]}
            </option>
          ))}
        </select>
        <label>
          Antes{" "}
          <select value={antes} onChange={(e) => setAntes(Number(e.target.value))}>
            {daVista.map((f, i) => (
              <option key={`${f.avaliacao_id}-${i}`} value={i}>
                {data(f.data)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Depois{" "}
          <select value={depois} onChange={(e) => setDepois(Number(e.target.value))}>
            {daVista.map((f, i) => (
              <option key={`${f.avaliacao_id}-${i}`} value={i}>
                {data(f.data)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="antes-depois" style={{ maxWidth: 480 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.url} alt={`${VISTAS[vista]} em ${data(a.data)}`} />
        <div className="depois" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={d.url} alt={`${VISTAS[vista]} em ${data(d.data)}`} />
        </div>
        <div className="divisa" style={{ left: `calc(${pos}% - 1px)` }} />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Comparar antes e depois"
        style={{ width: "100%", maxWidth: 480 }}
      />
      <p className="suave">
        Esquerda: {data(a.data)} · Direita: {data(d.data)}
      </p>
    </div>
  );
}
