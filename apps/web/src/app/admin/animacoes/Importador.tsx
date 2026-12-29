"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseNavegador } from "@/lib/supabase/browser";
import { agruparArquivos, casarArquivo, type ExercicioCatalogo } from "@/lib/animacoes";
import { GRUPOS } from "@/lib/treino";
import { criarComAnimacao, definirAnimacao, definirModelo3D } from "./acoes";

const LIMITE = 50 * 1024 * 1024;

/** Envia um arquivo para o bucket público "exercicios", na pasta do admin. */
async function enviar(usuarioId: string, arquivo: File): Promise<string> {
  if (arquivo.size > LIMITE) throw new Error(`${arquivo.name}: maior que 50 MB.`);
  const ext = (arquivo.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const path = `${usuarioId}/animacoes/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabaseNavegador()
    .storage.from("exercicios")
    .upload(path, arquivo, { contentType: arquivo.type || undefined, cacheControl: "31536000" });
  if (error) throw new Error(`${arquivo.name}: ${error.message}`);
  return path;
}

const titulo = (base: string) => base.replace(/\b\w/g, (c) => c.toUpperCase());

type Destino = { tipo: "existente"; id: string } | { tipo: "novo"; nome: string; grupo: string } | { tipo: "pular" };

interface Item {
  base: string;
  animacao: File;
  capa?: File;
  destino: Destino;
  status?: "ok" | "erro";
  erro?: string;
}

export function ImportarPacote({ usuarioId, catalogo }: { usuarioId: string; catalogo: (ExercicioCatalogo & { tem: boolean })[] }) {
  const router = useRouter();
  const [itens, setItens] = useState<Item[]>([]);
  const [fonte, setFonte] = useState("");
  const [feitos, setFeitos] = useState(0);
  const [pendente, iniciar] = useTransition();
  const porId = useMemo(() => new Map(catalogo.map((e) => [e.id, e])), [catalogo]);

  const escolher = (lista: FileList | null) => {
    const arquivos = [...(lista ?? [])];
    const porNome = new Map(arquivos.map((f) => [f.webkitRelativePath || f.name, f]));
    setFeitos(0);
    setItens(
      agruparArquivos([...porNome.keys()]).map((g) => {
        const casou = casarArquivo(g.animacao!, catalogo);
        return {
          base: g.base,
          animacao: porNome.get(g.animacao!)!,
          capa: g.capa ? porNome.get(g.capa) : undefined,
          destino: casou ? { tipo: "existente", id: casou.id } : { tipo: "pular" },
        };
      }),
    );
  };

  const mudar = (i: number, d: Destino) => setItens((l) => l.map((x, j) => (j === i ? { ...x, destino: d, status: undefined } : x)));
  const aImportar = itens.filter((x) => x.destino.tipo !== "pular" && x.status !== "ok");

  const importar = () =>
    iniciar(async () => {
      let n = 0;
      for (const item of itens) {
        if (item.destino.tipo === "pular" || item.status === "ok") continue;
        let r: { erro?: string };
        try {
          const animacao_path = await enviar(usuarioId, item.animacao);
          const animacao_capa_path = item.capa ? await enviar(usuarioId, item.capa) : null;
          const a = { animacao_path, animacao_capa_path, animacao_fonte: fonte };
          r =
            item.destino.tipo === "existente"
              ? await definirAnimacao(item.destino.id, a)
              : await criarComAnimacao(
                  { nome: item.destino.nome, grupo: item.destino.grupo, equipamento: "", nome_alternativo: titulo(item.base) },
                  a,
                );
        } catch (e) {
          r = { erro: (e as Error).message };
        }
        item.status = r.erro ? "erro" : "ok";
        item.erro = r.erro;
        n += 1;
        setFeitos(n);
        setItens((l) => [...l]);
      }
      router.refresh();
    });

  const repetidos = new Set(
    itens
      .filter((x) => x.destino.tipo === "existente")
      .map((x) => (x.destino as { id: string }).id)
      .filter((id, i, l) => l.indexOf(id) !== i),
  );

  return (
    <div className="cartao formulario" style={{ maxWidth: "none" }}>
      <p className="suave" style={{ margin: 0 }}>
        Selecione os arquivos do pacote (MP4, WebM ou GIF, e a capa em JPG/PNG/WebP com o mesmo nome, se houver). O app reconhece o
        exercício pelo nome do arquivo, em português ou inglês. Confira a lista antes de importar.
      </p>
      <label>
        Fonte e licença das animações
        <input value={fonte} onChange={(e) => setFonte(e.target.value)} placeholder="Ex.: Pacote X, licença comercial nº 123" maxLength={120} />
      </label>
      <label>
        Arquivos
        <input type="file" multiple accept="video/mp4,video/webm,image/gif,image/jpeg,image/png,image/webp" onChange={(e) => escolher(e.target.files)} />
      </label>

      {itens.length > 0 && (
        <>
          <p style={{ margin: 0 }}>
            {itens.length} animações no pacote · {itens.filter((x) => x.destino.tipo === "existente").length} reconhecidas ·{" "}
            {itens.filter((x) => x.destino.tipo === "pular").length} sem par
          </p>
          <div style={{ overflowX: "auto" }}>
            <table className="series" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Arquivo</th>
                  <th>Exercício no app</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((x, i) => (
                  <tr key={x.base}>
                    <td>
                      {x.animacao.name}
                      {x.capa && <span className="suave"> + capa</span>}
                    </td>
                    <td>
                      <select
                        aria-label={`Exercício para ${x.animacao.name}`}
                        value={x.destino.tipo === "existente" ? x.destino.id : x.destino.tipo}
                        onChange={(e) => {
                          const v = e.target.value;
                          mudar(i, v === "pular" ? { tipo: "pular" } : v === "novo" ? { tipo: "novo", nome: titulo(x.base), grupo: "corpo_inteiro" } : { tipo: "existente", id: v });
                        }}
                      >
                        <option value="pular">Não importar</option>
                        <option value="novo">Criar exercício novo</option>
                        {catalogo.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nome}
                            {e.tem ? " (substituir)" : ""}
                          </option>
                        ))}
                      </select>
                      {x.destino.tipo === "novo" && (
                        <div className="linha" style={{ marginTop: 6 }}>
                          <input
                            aria-label="Nome em português"
                            value={x.destino.nome}
                            onChange={(e) => mudar(i, { ...(x.destino as { tipo: "novo"; nome: string; grupo: string }), nome: e.target.value })}
                          />
                          <select
                            aria-label="Grupo"
                            value={x.destino.grupo}
                            onChange={(e) => mudar(i, { ...(x.destino as { tipo: "novo"; nome: string; grupo: string }), grupo: e.target.value })}
                          >
                            {Object.entries(GRUPOS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {x.destino.tipo === "existente" && repetidos.has(x.destino.id) && (
                        <div className="erro" style={{ fontSize: "0.85rem" }}>
                          Outro arquivo vai para {porId.get(x.destino.id)?.nome}; fica o último.
                        </div>
                      )}
                    </td>
                    <td>
                      {x.status === "ok" && <span aria-label="importada">✓</span>}
                      {x.status === "erro" && <span className="erro">{x.erro}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="linha">
            <button type="button" disabled={pendente || aImportar.length === 0 || !fonte.trim()} onClick={importar}>
              {pendente ? `Importando ${feitos} de ${aImportar.length + feitos}…` : `Importar ${aImportar.length} animações`}
            </button>
            {!fonte.trim() && <span className="suave">Informe a fonte e a licença para importar.</span>}
          </div>
        </>
      )}
    </div>
  );
}

/** Troca ou remove a animação de um exercício, direto no cartão do catálogo. */
export function TrocarAnimacao({
  usuarioId,
  exercicioId,
  tem,
  fonte,
  tem3d = false,
}: {
  usuarioId: string;
  exercicioId: string;
  tem: boolean;
  fonte: string | null;
  tem3d?: boolean;
}) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const trocar = (arquivo: File | undefined) =>
    arquivo &&
    iniciar(async () => {
      setErro(null);
      try {
        const path = await enviar(usuarioId, arquivo);
        const r = await definirAnimacao(exercicioId, { animacao_path: path, animacao_capa_path: null, animacao_fonte: fonte ?? "Própria" });
        if (r.erro) setErro(r.erro);
      } catch (e) {
        setErro((e as Error).message);
      }
      router.refresh();
    });
  const trocar3d = (arquivo: File | undefined) =>
    arquivo &&
    iniciar(async () => {
      setErro(null);
      try {
        if (!arquivo.name.toLowerCase().endsWith(".glb")) throw new Error("O modelo 3D precisa ser um arquivo .glb.");
        const path = await enviar(usuarioId, arquivo);
        const r = await definirModelo3D(exercicioId, path);
        if (r.erro) setErro(r.erro);
      } catch (e) {
        setErro((e as Error).message);
      }
      router.refresh();
    });
  const remover = () =>
    iniciar(async () => {
      const r = await definirAnimacao(exercicioId, { animacao_path: null, animacao_capa_path: null, animacao_fonte: null });
      if (r.erro) setErro(r.erro);
      router.refresh();
    });
  return (
    <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
      <label className="suave" style={{ fontSize: "0.85rem" }}>
        {pendente ? "Enviando…" : tem ? "Trocar animação" : "Enviar animação"}
        <input type="file" accept="video/mp4,video/webm,image/gif" disabled={pendente} onChange={(e) => trocar(e.target.files?.[0])} />
      </label>
      {tem && (
        <button type="button" className="secundario" disabled={pendente} onClick={remover}>
          Remover
        </button>
      )}
      <label className="suave" style={{ fontSize: "0.85rem" }}>
        {tem3d ? "Trocar modelo 3D (.glb)" : "Enviar modelo 3D (.glb, gira com o dedo)"}
        <input type="file" accept=".glb,model/gltf-binary" disabled={pendente} onChange={(e) => trocar3d(e.target.files?.[0])} />
      </label>
      {tem3d && (
        <button type="button" className="secundario" disabled={pendente} onClick={() => iniciar(async () => { const r = await definirModelo3D(exercicioId, null); if (r.erro) setErro(r.erro); router.refresh(); })}>
          Remover modelo 3D
        </button>
      )}
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
}
