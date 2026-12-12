"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { responderOnline } from "./acoes";

export interface CampoOnline {
  codigo: string;
  rotulo: string;
  unidade: string;
  min: number;
  max: number;
  orientacao: string;
}

const VISTAS = [
  { codigo: "anterior", nome: "De frente" },
  { codigo: "posterior", nome: "De costas" },
  { codigo: "lateral_direita", nome: "Lado direito" },
  { codigo: "lateral_esquerda", nome: "Lado esquerdo" },
];

export function FormOnline(props: {
  id: string;
  alunoId: string;
  campos: CampoOnline[];
  inicial: Record<string, number | string>;
  fotosIniciais: { vista: string; path: string }[];
  podeFotos: boolean;
}) {
  const router = useRouter();
  const [valores, setValores] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(props.inicial).map(([k, v]) => [k, String(v).replace(".", ",")])),
  );
  const [arquivos, setArquivos] = useState<Record<string, File>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function enviar() {
    iniciar(async () => {
      setErro(null);
      const respostas: Record<string, number | string> = {};
      for (const c of props.campos) {
        const t = (valores[c.codigo] ?? "").trim();
        if (!t) continue;
        const v = Number(t.replace(",", "."));
        if (!Number.isFinite(v) || v < c.min || v > c.max) {
          setErro(`${c.rotulo}: confira o valor (esperado entre ${c.min} e ${c.max} ${c.unidade}).`);
          return;
        }
        respostas[c.codigo] = v;
      }
      if (valores.observacoes?.trim()) respostas.observacoes = valores.observacoes.trim();
      const fotos = props.fotosIniciais.filter((f) => !arquivos[f.vista]);
      for (const [vista, arquivo] of Object.entries(arquivos)) {
        const ext = (arquivo.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${props.alunoId}/fotos/${crypto.randomUUID()}.${ext}`;
        const up = await supabaseNavegador().storage.from("saude").upload(path, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) {
          setErro(`Não foi possível enviar a foto: ${up.error.message}`);
          return;
        }
        fotos.push({ vista, path });
      }
      const r = await responderOnline(props.id, respostas, fotos);
      if (r.erro) setErro(r.erro);
      else router.push("/app/avaliacoes");
    });
  }

  return (
    <div className="formulario cartao">
      {props.campos.map((c) => (
        <label key={c.codigo}>
          {c.rotulo} ({c.unidade})
          <input
            inputMode="decimal"
            value={valores[c.codigo] ?? ""}
            onChange={(e) => setValores((x) => ({ ...x, [c.codigo]: e.target.value }))}
          />
          <span className="suave" style={{ fontSize: "0.85rem" }}>
            {c.orientacao}
          </span>
        </label>
      ))}
      <label>
        Observações
        <textarea rows={3} value={valores.observacoes ?? ""} onChange={(e) => setValores((x) => ({ ...x, observacoes: e.target.value }))} />
      </label>
      <h2>Fotos</h2>
      {props.podeFotos ? (
        <>
          <p className="suave">Roupa justa, luz de frente, corpo inteiro na foto e a câmera na altura do umbigo.</p>
          {VISTAS.map((v) => (
            <label key={v.codigo}>
              {v.nome}
              {props.fotosIniciais.some((f) => f.vista === v.codigo) && !arquivos[v.codigo] && <span className="suave"> · já enviada</span>}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setArquivos((x) => ({ ...x, [v.codigo]: f }));
                }}
              />
            </label>
          ))}
        </>
      ) : (
        <p className="aviso">
          Para enviar fotos, autorize fotos de avaliação em <a href="/app/privacidade">Privacidade e consentimentos</a>. As medidas podem ser
          enviadas sem fotos.
        </p>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="button" onClick={enviar} disabled={pendente}>
        {pendente ? "Enviando..." : "Enviar para o profissional"}
      </button>
    </div>
  );
}
