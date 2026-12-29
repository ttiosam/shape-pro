"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { publicarAntesDepois } from "@/lib/comunidade-acoes";
import {
  arrastar,
  BUCKET_COMUNIDADE,
  ENQUADRAMENTO_INICIAL,
  FORMATOS,
  lerPeso,
  molduras,
  type Enquadramento,
  type Formato,
} from "@/lib/antes-depois";
import {
  abrirFoto,
  carregarRecursos,
  desenhar,
  gerarArquivo,
  type DadosAntesDepois,
  type FotoCarregada,
  type Recursos,
} from "@/lib/antes-depois-navegador";

type Lado = "antes" | "depois";
const NOMES: Record<Lado, string> = { antes: "Antes", depois: "Depois" };
const AJUSTES = [
  ["zoom", "Zoom", 1, 3],
  ["y", "Altura", -1, 1],
  ["x", "Lado", -1, 1],
] as const;

export function Gerador({ usuarioId, comunidade }: { usuarioId: string; comunidade: { id: string; nome: string; fechada: boolean } }) {
  const id = useId();
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const arraste = useRef<{ lado: Lado; x: number; y: number } | null>(null);
  const [recursos, setRecursos] = useState<Recursos | null>(null);
  const [formato, setFormato] = useState<Formato>("feed");
  const [fotos, setFotos] = useState<Record<Lado, FotoCarregada | null>>({ antes: null, depois: null });
  const [pesos, setPesos] = useState<Record<Lado, string>>({ antes: "", depois: "" });
  const [quantidade, setQuantidade] = useState("");
  const [unidade, setUnidade] = useState<"semanas" | "meses">("semanas");
  const [descricao, setDescricao] = useState("");
  const [legenda, setLegenda] = useState("");
  const [autorizo, setAutorizo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    carregarRecursos().then(setRecursos, () => setErro("Não foi possível carregar a arte. Recarregue a página."));
  }, []);

  const dados: DadosAntesDepois = {
    formato,
    comunidade: comunidade.nome,
    antes: fotos.antes,
    depois: fotos.depois,
    pesoAntes: lerPeso(pesos.antes),
    pesoDepois: lerPeso(pesos.depois),
    periodo: /^\d{1,3}$/.test(quantidade) ? { quantidade: Number(quantidade), unidade } : null,
    descricao,
  };
  useEffect(() => {
    if (canvas.current && recursos) desenhar(canvas.current, dados, recursos);
  });

  const pesoInvalido = (lado: Lado) => pesos[lado].trim() !== "" && lerPeso(pesos[lado]) === null;
  const pronto = Boolean(recursos && fotos.antes && fotos.depois) && !pesoInvalido("antes") && !pesoInvalido("depois");

  async function escolher(lado: Lado, e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setErro(null);
    try {
      const imagem = await abrirFoto(arquivo);
      setFotos((f) => ({ ...f, [lado]: { imagem, enquadramento: ENQUADRAMENTO_INICIAL } }));
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  function enquadrar(lado: Lado, muda: (f: FotoCarregada) => Enquadramento) {
    setFotos((f) => (f[lado] ? { ...f, [lado]: { ...f[lado], enquadramento: muda(f[lado]) } } : f));
  }

  function ponto(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const escala = e.currentTarget.width / r.width;
    return { x: (e.clientX - r.left) * escala, y: (e.clientY - r.top) * escala };
  }

  function pegar(e: React.PointerEvent<HTMLCanvasElement>) {
    const p = ponto(e);
    const m = molduras(formato, descricao.trim() !== "");
    const lado = (["antes", "depois"] as const).find(
      (l) => p.x >= m[l].x && p.x <= m[l].x + m[l].largura && p.y >= m[l].y && p.y <= m[l].y + m[l].altura,
    );
    if (!lado || !fotos[lado]) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arraste.current = { lado, ...p };
  }

  function mover(e: React.PointerEvent<HTMLCanvasElement>) {
    const a = arraste.current;
    if (!a) return;
    const p = ponto(e);
    const m = molduras(formato, descricao.trim() !== "")[a.lado];
    arraste.current = { lado: a.lado, ...p };
    enquadrar(a.lado, (f) => arrastar({ largura: f.imagem.width, altura: f.imagem.height }, m, f.enquadramento, p.x - a.x, p.y - a.y));
  }

  async function compartilhar(baixar: boolean) {
    setErro(null);
    setAviso(null);
    setOcupado("compartilhar");
    try {
      const blob = await gerarArquivo(dados, recursos!);
      const arquivo = new File([blob], `meu-shape-antes-e-depois-${formato}.jpg`, { type: "image/jpeg" });
      if (!baixar && navigator.canShare?.({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], title: "Meu antes e depois" });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = arquivo.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setAviso("Imagem baixada.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErro("Não foi possível compartilhar. Tente baixar a imagem.");
    } finally {
      setOcupado(null);
    }
  }

  async function publicar(e: React.FormEvent) {
    e.preventDefault();
    if (!pronto || !autorizo) return;
    setErro(null);
    setOcupado("publicar");
    const arquivos = supabaseNavegador().storage.from(BUCKET_COMUNIDADE);
    const path = `${usuarioId}/${crypto.randomUUID()}.jpg`;
    try {
      const blob = await gerarArquivo({ ...dados, formato: "feed" }, recursos!);
      const { error } = await arquivos.upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw new Error("Não foi possível enviar a imagem. Confira a internet e tente de novo.");
      const falha = await publicarAntesDepois(comunidade.id, path, autorizo, legenda);
      if (falha) {
        await arquivos.remove([path]);
        throw new Error(falha);
      }
      router.push(`/app/comunidade/${comunidade.id}?ok=${encodeURIComponent("Seu antes e depois foi publicado!")}`);
      router.refresh();
    } catch (err) {
      setErro((err as Error).message);
      setOcupado(null);
    }
  }

  return (
    <form onSubmit={publicar} className="gerador">
      <section className="cartao pilha">
        <h2>1. Fotos</h2>
        <div className="dupla">
          {(["antes", "depois"] as const).map((lado) => (
            <div key={lado} className="pilha gerador-foto" role="group" aria-label={`Foto de ${NOMES[lado].toLowerCase()}`}>
              <input id={`${id}-${lado}`} type="file" accept="image/*" className="sr" onChange={(e) => escolher(lado, e)} />
              <label htmlFor={`${id}-${lado}`} className={`botao${fotos[lado] ? " secundario" : ""}`}>
                {fotos[lado] ? `Trocar ${lado}` : `Foto de ${lado}`}
              </label>
              {fotos[lado] &&
                AJUSTES.map(([campo, nome, min, max]) => (
                  <label key={campo} className="pequeno">
                    {nome}
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.01}
                      value={fotos[lado]!.enquadramento[campo]}
                      onChange={(e) => enquadrar(lado, (f) => ({ ...f.enquadramento, [campo]: Number(e.target.value) }))}
                    />
                  </label>
                ))}
            </div>
          ))}
        </div>
        <p className="suave pequeno" style={{ margin: 0 }}>Dica: use fotos de corpo parecido, na mesma pose e distância.</p>
      </section>

      <section className="cartao pilha">
        <h2>2. Descrição <span className="suave pequeno">(tudo opcional)</span></h2>
        <div className="dupla">
          {(["antes", "depois"] as const).map((lado) => (
            <label key={lado}>
              Peso {lado} (kg)
              <input
                inputMode="decimal"
                maxLength={5}
                placeholder={lado === "antes" ? "72" : "80"}
                value={pesos[lado]}
                aria-invalid={pesoInvalido(lado)}
                onChange={(e) => setPesos((p) => ({ ...p, [lado]: e.target.value }))}
              />
              {pesoInvalido(lado) && <span className="erro pequeno">Use um peso entre 30 e 300.</span>}
            </label>
          ))}
          <label>
            Em quanto tempo
            <input inputMode="numeric" maxLength={3} placeholder="12" value={quantidade} onChange={(e) => setQuantidade(e.target.value.replace(/\D/g, ""))} />
          </label>
          <label>
            Período
            <select value={unidade} onChange={(e) => setUnidade(e.target.value as "semanas" | "meses")}>
              <option value="semanas">Semanas</option>
              <option value="meses">Meses</option>
            </select>
          </label>
        </div>
        <label>
          Sua descrição na imagem
          <textarea rows={2} maxLength={110} placeholder="Treino 4 vezes por semana e muita constância" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <p className="suave pequeno" style={{ margin: 0 }}>Com os dois pesos, a imagem mostra sozinha quanto você ganhou ou perdeu.</p>
      </section>

      <section className="cartao pilha">
        <h2>3. Sua imagem</h2>
        <fieldset className="tamanhos">
          <legend className="sr">Formato</legend>
          {(Object.keys(FORMATOS) as Formato[]).map((f) => (
            <label key={f}>
              <input type="radio" name={`${id}-formato`} checked={formato === f} onChange={() => setFormato(f)} />
              <span>{FORMATOS[f].nome}</span>
            </label>
          ))}
        </fieldset>
        <canvas
          ref={canvas}
          width={FORMATOS[formato].largura}
          height={FORMATOS[formato].altura}
          className="previa-antes-depois"
          role="img"
          aria-label="Prévia da imagem de antes e depois"
          onPointerDown={pegar}
          onPointerMove={mover}
          onPointerUp={() => (arraste.current = null)}
          onPointerCancel={() => (arraste.current = null)}
        />
        {(fotos.antes || fotos.depois) && <p className="suave pequeno" style={{ margin: 0 }}>Arraste cada foto para ajustar o enquadramento.</p>}
        <div className="acoes-form">
          <button type="button" className="secundario" disabled={!pronto || ocupado !== null} onClick={() => compartilhar(false)}>
            Compartilhar
          </button>
          <button type="button" className="secundario" disabled={!pronto || ocupado !== null} onClick={() => compartilhar(true)}>
            Baixar
          </button>
        </div>
        {aviso && <p className="aviso-ok" role="status" style={{ margin: 0 }}>{aviso}</p>}
      </section>

      <section className="cartao pilha">
        <h2>4. Publicar na comunidade</h2>
        <label>
          Texto do post (opcional)
          <textarea rows={2} maxLength={1000} value={legenda} onChange={(e) => setLegenda(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={autorizo} onChange={(e) => setAutorizo(e.target.checked)} />
          <span>
            Sou eu nas duas fotos e autorizo mostrar esta imagem, com os dados que preenchi,{" "}
            {comunidade.fechada ? `aos membros de ${comunidade.nome}` : "a todos que usam o app, porque esta comunidade é aberta"}. Posso apagar quando quiser.
          </span>
        </label>
        <button type="submit" disabled={!pronto || !autorizo || ocupado !== null}>
          {ocupado === "publicar" ? "Publicando…" : "Publicar na comunidade"}
        </button>
      </section>
      {erro && <p className="erro" role="alert">{erro}</p>}
    </form>
  );
}
