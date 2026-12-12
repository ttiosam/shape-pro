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
import { Midia } from "../Midia";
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

  const contar = useCallback(async () => setNaFila((await fila.pendentes()).length), [fila]);
  const sincronizar = useCallback(async () => {
    const r = await fila.sincronizar();
    if (r.falhas.length) setMensagem(r.falhas.map((f) => f.erro).join(" "));
    await contar();
  }, [fila, contar]);

  useEffect(() => {
    setEstado(lerEstado(treino.id));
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
      <p>
        <strong>
          {progresso.feitas} de {progresso.total} séries
        </strong>
        {progresso.volume_kg > 0 && <span className="suave"> · {progresso.volume_kg.toLocaleString("pt-BR")} kg</span>}
      </p>

      {treino.exercicios.map((e, i) => {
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
            <Midia url={ex.midia_url} nome={ex.nome} />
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
