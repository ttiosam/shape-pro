"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { armazenamentoIndexedDB, armazenamentoMemoria, FilaOffline, type Executor } from "@/lib/offline";
import {
  chaveSerie,
  descreverPrescricao,
  formatarTempo,
  progressoExecucao,
  repeticoesPadrao,
  rotulosDeGrupo,
  type SerieFeita,
} from "@/lib/treino";
import type { TreinoDoPrograma } from "../dados";
import { Animacao, Musculos } from "../Animacao";
import { Modelo3D } from "../Modelo3D";
import { concluirExecucao, desfazerSerie, iniciarExecucao, registrarFeedback, registrarSerie } from "./acoes";
import { Feedback } from "./Feedback";

const EXECUTORES: Record<string, Executor> = {
  iniciar: iniciarExecucao as Executor,
  serie: registrarSerie as Executor,
  desfazer: desfazerSerie as Executor,
  concluir: concluirExecucao as Executor,
  feedback: registrarFeedback as Executor,
};

/** Execução em andamento guardada no aparelho para retomar se a página fechar. */
interface Estado {
  id: string;
  iniciadaEm: string;
  feitas: Record<string, SerieFeita>;
  trocados: string[];
}

const DOZE_HORAS = 12 * 3600 * 1000;
const CHAVE_MODO = "shape-modo-treino";
type Modo = "foco" | "lista";
const chaveLocal = (treinoId: string) => `shape-execucao-${treinoId}`;

function lerEstado(treinoId: string): Estado | null {
  try {
    const e = JSON.parse(localStorage.getItem(chaveLocal(treinoId)) ?? "null") as Estado | null;
    if (e && Date.now() - new Date(e.iniciadaEm).getTime() < DOZE_HORAS) return e;
  } catch {
    // estado corrompido: começa de novo
  }
  return null;
}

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

/** Contagem regressiva do descanso entre séries. */
export function Descanso({ fim, total, onFechar }: { fim: number; total: number; onFechar: () => void }) {
  const [agora, setAgora] = useState(() => Date.now());
  const avisou = useRef(false);
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const restante = Math.max(0, Math.ceil((fim - agora) / 1000));
  useEffect(() => {
    if (restante === 0 && !avisou.current) {
      avisou.current = true;
      sinalFim();
    }
  }, [restante]);
  return (
    <div className="descanso" role="timer" aria-live="polite">
      <span>
        Descanso <strong>{restante > 0 ? formatarTempo(restante) : "terminou"}</strong>
        <span className="suave"> de {formatarTempo(total)}</span>
      </span>
      <button type="button" className="secundario" onClick={onFechar}>
        {restante > 0 ? "Pular" : "Fechar"}
      </button>
    </div>
  );
}

const numero = (v: string): number | null => {
  const t = v.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const Icone = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="currentColor">
    <path d={d} />
  </svg>
);
const ICONES = {
  anterior: "M6 5h2.5v14H6zM20 5v14L9.5 12z",
  proximo: "M15.5 5H18v14h-2.5zM4 5l10.5 7L4 19z",
  pausar: "M7 5h3.5v14H7zm6.5 0H17v14h-3.5z",
  continuar: "M7 4.5v15L19.5 12z",
};

/** 00:27, 12:05 ou 1:02:09 (relógio do treino). */
export function relogio(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  const dd = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dd(m)}:${dd(s)}` : `${dd(m)}:${dd(s)}`;
}

/** Tempo desde o início do treino, atualizado a cada segundo. */
function useDecorrido(inicio: string | null): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!inicio) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [inicio]);
  return inicio ? Math.max(0, Math.floor((agora - Date.parse(inicio)) / 1000)) : 0;
}

/**
 * Palco do modo "um por vez": animação em destaque, tempo de treino, nome,
 * posição (exercício 5/7), músculos e os controles anterior / pausar / próximo.
 */
export function Palco({
  ex,
  posicao,
  total,
  decorrido,
  pausada,
  onAnterior,
  onPausar,
  onProximo,
}: {
  ex: TreinoDoPrograma["exercicios"][number]["exercicio"];
  posicao: number;
  total: number;
  decorrido: number;
  pausada: boolean;
  onAnterior: () => void;
  onPausar: () => void;
  onProximo: () => void;
}) {
  return (
    <section className="palco" aria-label={`Exercício ${posicao} de ${total}`}>
      {ex.modelo_3d_url ? (
        <Modelo3D url={ex.modelo_3d_url} video={ex.animacao_url ?? ex.midia_url} capa={ex.animacao_capa_url} nome={ex.nome} pausada={pausada} />
      ) : (
        <Animacao url={ex.animacao_url} capa={ex.animacao_capa_url} midia={ex.midia_url} nome={ex.nome} pausada={pausada} />
      )}
      <div className="palco-tempo" role="timer" aria-label="Tempo de treino">
        {relogio(decorrido)}
      </div>
      <h2 className="palco-nome">{ex.nome}</h2>
      <p className="palco-contador">{`Exercício ${posicao}/${total}`}</p>
      <Musculos principais={ex.musculos} secundarios={ex.musculos_secundarios} />
      <div className="palco-controles" role="group" aria-label="Navegar entre exercícios">
        <button type="button" onClick={onAnterior} disabled={posicao <= 1} aria-label="Exercício anterior">
          <Icone d={ICONES.anterior} />
        </button>
        <button type="button" onClick={onPausar} aria-label={pausada ? "Continuar animação" : "Pausar animação"}>
          <Icone d={pausada ? ICONES.continuar : ICONES.pausar} />
        </button>
        <button type="button" onClick={onProximo} disabled={posicao >= total} aria-label="Próximo exercício">
          <Icone d={ICONES.proximo} />
        </button>
      </div>
    </section>
  );
}

export function Execucao({ treino }: { treino: TreinoDoPrograma }) {
  const fila = useMemo(
    () => new FilaOffline(typeof indexedDB === "undefined" ? armazenamentoMemoria() : armazenamentoIndexedDB("shape-pro-treino"), EXECUTORES),
    [],
  );
  const [estado, setEstado] = useState<Estado | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [rascunho, setRascunho] = useState<Record<string, { reps: string; carga: string }>>({});
  const [descanso, setDescanso] = useState<{ fim: number; total: number } | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [naFila, setNaFila] = useState(0);
  const [online, setOnline] = useState(true);
  const [concluida, setConcluida] = useState<{ id: string; feitas: number; volume_kg: number; duracao: number } | null>(null);
  const rotulos = rotulosDeGrupo(treino.exercicios);
  const [modo, setModo] = useState<Modo>("foco");
  const [indice, setIndice] = useState(0);
  const [pausada, setPausada] = useState(false);
  const decorrido = useDecorrido(estado?.iniciadaEm ?? null);
  const trocarModo = (m: Modo) => {
    setModo(m);
    localStorage.setItem(CHAVE_MODO, m);
  };

  const contar = useCallback(async () => setNaFila((await fila.pendentes()).length), [fila]);
  const sincronizar = useCallback(async () => {
    const r = await fila.sincronizar();
    if (r.falhas.length) setMensagem(r.falhas.map((f) => f.erro).join(" "));
    await contar();
  }, [fila, contar]);

  useEffect(() => {
    const salvo = lerEstado(treino.id);
    setEstado(salvo);
    if (localStorage.getItem(CHAVE_MODO) === "lista") setModo("lista");
    // Retoma no primeiro exercício com série pendente.
    if (salvo) {
      const i = treino.exercicios.findIndex((e) => Array.from({ length: e.series }, (_, s) => chaveSerie(e.id, s + 1)).some((k) => !salvo.feitas[k]));
      if (i > 0) setIndice(i);
    }
    setCarregado(true);
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void sincronizar();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if (navigator.onLine) void sincronizar();
    else void contar();
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [treino.id, sincronizar, contar]);

  const guardar = (e: Estado | null) => {
    setEstado(e);
    if (e) localStorage.setItem(chaveLocal(treino.id), JSON.stringify(e));
    else localStorage.removeItem(chaveLocal(treino.id));
  };

  const executar = async (execId: string, tipo: string, args: unknown[]) => {
    const r = await fila.executar(execId, tipo, args);
    if (r.erro) setMensagem(r.erro);
    await contar();
    return r;
  };

  const garantirInicio = async (): Promise<Estado> => {
    if (estado) return estado;
    const novo: Estado = { id: crypto.randomUUID(), iniciadaEm: new Date().toISOString(), feitas: {}, trocados: [] };
    guardar(novo);
    await executar(novo.id, "iniciar", [novo.id, treino.id, novo.iniciadaEm]);
    return novo;
  };

  const valor = (k: string, campo: "reps" | "carga", padrao: number | null) =>
    rascunho[k]?.[campo] ?? (padrao == null ? "" : String(padrao).replace(".", ","));

  const marcar = async (e: TreinoDoPrograma["exercicios"][number], serie: number) => {
    setMensagem(null);
    const k = chaveSerie(e.id, serie);
    const atual = await garantirInicio();
    const trocou = atual.trocados.includes(e.id);
    const feita: SerieFeita = {
      repeticoes: numero(valor(k, "reps", repeticoesPadrao(e.repeticoes))),
      carga_kg: numero(valor(k, "carga", e.ultima_carga ?? e.carga_kg)),
      trocou,
    };
    feita.repeticoes = feita.repeticoes == null ? null : Math.round(feita.repeticoes);
    guardar({ ...atual, feitas: { ...atual.feitas, [k]: feita } });
    // A carga usada vira a sugestão das próximas séries do mesmo exercício.
    if (feita.carga_kg != null) {
      setRascunho((r) => {
        const n = { ...r };
        for (let s = serie + 1; s <= e.series; s++) {
          const ks = chaveSerie(e.id, s);
          if (!atual.feitas[ks] && !r[ks]?.carga) n[ks] = { reps: r[ks]?.reps ?? valor(ks, "reps", repeticoesPadrao(e.repeticoes)), carga: String(feita.carga_kg).replace(".", ",") };
        }
        return n;
      });
    }
    await executar(atual.id, "serie", [atual.id, e.id, serie, feita.repeticoes, feita.carga_kg, trocou]);
    // Em bi-set/tri-set o descanso vem depois do último exercício do grupo.
    const i = treino.exercicios.indexOf(e);
    const proximo = treino.exercicios[i + 1];
    const meioDeGrupo = e.grupo > 0 && proximo?.grupo === e.grupo;
    if (e.descanso_s > 0 && !meioDeGrupo) setDescanso({ fim: Date.now() + e.descanso_s * 1000, total: e.descanso_s });
    // No modo "um por vez", terminou o exercício (ou é a vez do próximo do bi-set): avança.
    const feitasAgora = { ...atual.feitas, [k]: feita };
    const terminou = Array.from({ length: e.series }, (_, s) => chaveSerie(e.id, s + 1)).every((x) => feitasAgora[x]);
    if (proximo && (terminou || meioDeGrupo)) setIndice(i + 1);
  };

  const desfazer = async (teId: string, serie: number) => {
    if (!estado) return;
    const feitas = { ...estado.feitas };
    delete feitas[chaveSerie(teId, serie)];
    guardar({ ...estado, feitas });
    await executar(estado.id, "desfazer", [estado.id, teId, serie]);
  };

  const trocar = async (teId: string) => {
    const atual = await garantirInicio();
    const trocados = atual.trocados.includes(teId) ? atual.trocados.filter((x) => x !== teId) : [...atual.trocados, teId];
    guardar({ ...atual, trocados });
  };

  const concluir = async () => {
    if (!estado) return;
    const p = progressoExecucao(treino.exercicios, estado.feitas);
    if (p.feitas < p.total && !confirm(`Você fez ${p.feitas} de ${p.total} séries. Concluir assim mesmo?`)) return;
    const fim = new Date().toISOString();
    const r = await executar(estado.id, "concluir", [estado.id, fim]);
    if (r.erro) return;
    setDescanso(null);
    setConcluida({ id: estado.id, feitas: p.feitas, volume_kg: p.volume_kg, duracao: Math.round((Date.parse(fim) - Date.parse(estado.iniciadaEm)) / 1000) });
    guardar(null);
  };

  if (!carregado) return <p className="suave">Carregando…</p>;

  if (concluida) {
    return (
      <section className="cartao">
        <h2>Treino concluído</h2>
        <p>
          {concluida.feitas} séries · {concluida.volume_kg.toLocaleString("pt-BR")} kg de volume · {formatarTempo(concluida.duracao)}
        </p>
        {naFila > 0 && <p className="aviso">Sem conexão: o registro fica neste aparelho e é enviado quando a internet voltar.</p>}
        <Feedback
          exercicios={treino.exercicios.map((e) => ({ id: e.id, nome: e.exercicio.nome }))}
          onEnviar={(d) => executar(concluida.id, "feedback", [concluida.id, d.borg, d.dorLocal, d.dorIntensidade, d.naoFez, d.comentario])}
        />
        <Link className="botao secundario" href="/app/treino">
          Voltar para o programa
        </Link>
      </section>
    );
  }

  const progresso = progressoExecucao(treino.exercicios, estado?.feitas ?? {});

  return (
    <>
      {(!online || naFila > 0) && (
        <p className="aviso" role="status">
          {online ? "Enviando" : "Sem conexão"}: {naFila} registro(s) guardado(s) neste aparelho.{" "}
          {online && (
            <button type="button" className="secundario" onClick={() => void sincronizar()}>
              Enviar agora
            </button>
          )}
        </p>
      )}
      {mensagem && (
        <p className="erro" role="alert">
          {mensagem}
        </p>
      )}
      <div className="linha" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <p style={{ margin: 0 }}>
          <strong>
            {progresso.feitas} de {progresso.total} séries
          </strong>
          {progresso.volume_kg > 0 && <span className="suave"> · {progresso.volume_kg.toLocaleString("pt-BR")} kg</span>}
        </p>
        <div className="alternar-modo" role="group" aria-label="Como ver o treino">
          <button type="button" className={modo === "foco" ? undefined : "secundario"} aria-pressed={modo === "foco"} onClick={() => trocarModo("foco")}>
            Um por vez
          </button>
          <button type="button" className={modo === "lista" ? undefined : "secundario"} aria-pressed={modo === "lista"} onClick={() => trocarModo("lista")}>
            Lista
          </button>
        </div>
      </div>

      {modo === "foco" &&
        treino.exercicios[indice] &&
        (() => {
          const e = treino.exercicios[indice]!;
          const ex = estado?.trocados.includes(e.id) && e.alternativo ? e.alternativo : e.exercicio;
          return (
            <Palco
              ex={ex}
              posicao={indice + 1}
              total={treino.exercicios.length}
              decorrido={decorrido}
              pausada={pausada}
              onAnterior={() => setIndice((a) => Math.max(0, a - 1))}
              onPausar={() => setPausada((p) => !p)}
              onProximo={() => setIndice((a) => Math.min(treino.exercicios.length - 1, a + 1))}
            />
          );
        })()}

      {treino.exercicios.map((e, i) => {
        if (modo === "foco" && i !== indice) return null;
        const trocado = estado?.trocados.includes(e.id) ?? false;
        const ex = trocado && e.alternativo ? e.alternativo : e.exercicio;
        return (
          <section key={e.id} className="cartao exercicio-execucao">
            <div className="linha" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
              <h2 style={{ margin: 0 }}>
                <span className="suave">{rotulos[i]}</span> {ex.nome}
              </h2>
              {e.alternativo && (
                <button type="button" className="secundario" onClick={() => void trocar(e.id)}>
                  {trocado ? `Voltar para ${e.exercicio.nome}` : `Trocar por ${e.alternativo.nome}`}
                </button>
              )}
            </div>
            <p className="suave">
              {descreverPrescricao(e)}
              {e.metodo !== "normal" && ` · ${e.metodo_nome}`}
              {e.cadencia && ` · cadência ${e.cadencia}`}
              {e.ultima_carga != null && ` · última carga ${String(e.ultima_carga).replace(".", ",")} kg`}
            </p>
            {e.observacoes && <p>{e.observacoes}</p>}
            {modo === "lista" && (
              <>
                <Animacao url={ex.animacao_url} capa={ex.animacao_capa_url} midia={ex.midia_url} nome={ex.nome} />
                <Musculos principais={ex.musculos} secundarios={ex.musculos_secundarios} />
              </>
            )}
            {ex.instrucoes && (
              <details>
                <summary>Como fazer</summary>
                <p>{ex.instrucoes}</p>
              </details>
            )}
            <table className="series">
              <thead>
                <tr>
                  <th>Série</th>
                  <th>Repetições</th>
                  <th>Carga (kg)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: e.series }, (_, s) => s + 1).map((s) => {
                  const k = chaveSerie(e.id, s);
                  const feita = estado?.feitas[k];
                  return (
                    <tr key={s} className={feita ? "feita" : undefined}>
                      <td>{s}</td>
                      {feita ? (
                        <>
                          <td>{feita.repeticoes ?? "—"}</td>
                          <td>{feita.carga_kg == null ? "—" : String(feita.carga_kg).replace(".", ",")}</td>
                          <td>
                            <span aria-label="feita">✓</span>{" "}
                            <button type="button" className="secundario" onClick={() => void desfazer(e.id, s)}>
                              Desfazer
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>
                            <input
                              inputMode="numeric"
                              aria-label={`Repetições da série ${s} de ${ex.nome}`}
                              value={valor(k, "reps", repeticoesPadrao(e.repeticoes))}
                              placeholder={e.repeticoes.endsWith("s") ? e.repeticoes : ""}
                              onChange={(ev) => setRascunho((r) => ({ ...r, [k]: { reps: ev.target.value, carga: valor(k, "carga", e.ultima_carga ?? e.carga_kg) } }))}
                              size={4}
                            />
                          </td>
                          <td>
                            <input
                              inputMode="decimal"
                              aria-label={`Carga da série ${s} de ${ex.nome}`}
                              value={valor(k, "carga", e.ultima_carga ?? e.carga_kg)}
                              onChange={(ev) => setRascunho((r) => ({ ...r, [k]: { reps: valor(k, "reps", repeticoesPadrao(e.repeticoes)), carga: ev.target.value } }))}
                              size={5}
                            />
                          </td>
                          <td>
                            <button type="button" onClick={() => void marcar(e, s)}>
                              Feita
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}

      <div className="linha">
        <button type="button" disabled={!estado || progresso.feitas === 0} onClick={() => void concluir()}>
          Concluir treino
        </button>
      </div>

      {descanso && <Descanso fim={descanso.fim} total={descanso.total} onFechar={() => setDescanso(null)} />}
    </>
  );
}
