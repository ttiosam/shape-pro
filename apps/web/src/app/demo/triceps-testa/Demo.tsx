"use client";

import { useEffect, useState } from "react";
import { Palco } from "@/app/app/treino/[treinoId]/Execucao";

const EX = {
  nome: "Tríceps testa",
  grupo: "triceps",
  equipamento: "barra",
  instrucoes: null,
  midia_path: null,
  animacao_url: "/exercicios/triceps-testa.mp4",
  animacao_capa_url: "/exercicios/triceps-testa.jpg",
  modelo_3d_url: "/exercicios/triceps-testa.glb",
  musculos: ["triceps"],
  musculos_secundarios: [],
};

/** Prévia do palco do treino com a primeira animação própria, para aprovação. */
export function Demo() {
  const [pausada, setPausada] = useState(false);
  const [seg, setSeg] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeg((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <Palco
      ex={EX}
      posicao={5}
      total={7}
      decorrido={seg}
      pausada={pausada}
      onAnterior={() => {}}
      onPausar={() => setPausada((p) => !p)}
      onProximo={() => {}}
    />
  );
}
