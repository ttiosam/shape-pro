"use client";

import { useEffect, useRef, useState } from "react";

const fmt = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  const resto = s - m * 60;
  return `${String(m).padStart(2, "0")}:${resto.toFixed(1).padStart(4, "0")}`;
};

function sinalFim() {
  try {
    navigator.vibrate?.([300, 150, 300]);
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // sem som disponível
  }
}

/**
 * Cronômetro da sessão. Com `duracao` (segundos), conta de forma regressiva e
 * avisa no fim (som e vibração). Sem duração, é progressivo e pode lançar o
 * tempo no campo do teste.
 */
export function Cronometro({ duracao, onUsar }: { duracao?: number; onUsar?: (segundos: number) => void }) {
  const [acumulado, setAcumulado] = useState(0);
  const [inicio, setInicio] = useState<number | null>(null);
  const [agora, setAgora] = useState(0);
  const avisou = useRef(false);

  useEffect(() => {
    if (inicio == null) return;
    const t = setInterval(() => setAgora(Date.now()), 100);
    return () => clearInterval(t);
  }, [inicio]);

  const decorrido = acumulado + (inicio != null ? Math.max(0, agora - inicio) : 0);
  const restante = duracao ? duracao * 1000 - decorrido : null;

  useEffect(() => {
    if (restante != null && restante <= 0 && inicio != null && !avisou.current) {
      avisou.current = true;
      setAcumulado(duracao! * 1000);
      setInicio(null);
      sinalFim();
    }
  }, [restante, inicio, duracao]);

  const iniciar = () => {
    const t = Date.now();
    setAgora(t);
    setInicio(t);
  };
  const pausar = () => {
    setAcumulado(decorrido);
    setInicio(null);
  };
  const zerar = () => {
    setAcumulado(0);
    setInicio(null);
    avisou.current = false;
  };

  return (
    <div className="linha cronometro" role="timer" aria-live="off">
      <strong style={{ fontVariantNumeric: "tabular-nums", fontSize: "1.4rem" }}>{fmt(restante ?? decorrido)}</strong>
      {duracao && <span className="suave">de {fmt(duracao * 1000).slice(0, 5)}</span>}
      {inicio == null ? (
        <button type="button" onClick={iniciar} disabled={restante != null && restante <= 0}>
          {decorrido > 0 ? "Continuar" : "Iniciar"}
        </button>
      ) : (
        <button type="button" onClick={pausar}>
          Parar
        </button>
      )}
      <button type="button" className="secundario" onClick={zerar}>
        Zerar
      </button>
      {!duracao && onUsar && decorrido > 0 && inicio == null && (
        <button type="button" className="secundario" onClick={() => onUsar(Math.round(decorrido / 10) / 100)}>
          Lançar {fmt(decorrido)} no teste
        </button>
      )}
    </div>
  );
}
