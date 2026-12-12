"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  alternarSequencia,
  DIAS,
  descreverBloco,
  descreverPrescricao,
  escreverPace,
  GRUPOS,
  lerPace,
  MODALIDADES,
  rotulosDeGrupo,
  validarPrograma,
  type Aerobico,
  type BlocoAerobico,
  type EstruturaPrograma,
  type ExercicioPrescrito,
  type TreinoEditor,
} from "@/lib/treino";
import { arquivarPrograma, copiarPrograma, publicarPrograma, salvarComoModelo, salvarPrograma } from "./acoes";

export interface ExercicioOpcao {
  id: string;
  nome: string;
  grupo: string;
  equipamento: string;
}
export interface MetodoOpcao {
  codigo: string;
  nome: string;
  descricao: string;
  agrupa: number;
}

const novoExercicio = (): ExercicioPrescrito => ({
  exercicio_id: "",
  alternativo_id: null,
  metodo: "tradicional",
  grupo: 0,
  series: 3,
  repeticoes: "10",
  carga_kg: null,
  descanso_s: 60,
});

function SeletorExercicio({
  valor,
  opcoes,
  onChange,
  vazio,
  rotulo,
}: {
  valor: string | null | undefined;
  opcoes: ExercicioOpcao[];
  onChange: (id: string) => void;
  vazio: string;
  rotulo: string;
}) {
  const porGrupo = useMemo(() => {
    const m = new Map<string, ExercicioOpcao[]>();
    for (const o of opcoes) m.set(o.grupo, [...(m.get(o.grupo) ?? []), o]);
    return [...m.entries()];
  }, [opcoes]);
  return (
    <select value={valor ?? ""} onChange={(e) => onChange(e.target.value)} aria-label={rotulo} style={{ maxWidth: 240 }}>
      <option value="">{vazio}</option>
      {porGrupo.map(([g, os]) => (
        <optgroup key={g} label={GRUPOS[g] ?? g}>
          {os.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function EditorPrograma(props: {
  id: string;
  alunoId: string;
  status: "rascunho" | "publicado" | "arquivado";
  assinatura: string | null;
  publicadoEm: string | null;
  inicial: EstruturaPrograma;
  exercicios: ExercicioOpcao[];
  metodos: MetodoOpcao[];
  alunos: { aluno_id: string; nome: string }[];
}) {
  const router = useRouter();
  const editavel = props.status === "rascunho";
  const [p, setP] = useState<EstruturaPrograma>(props.inicial);
  const [aba, setAba] = useState(0);
  const [msg, setMsg] = useState<{ erro?: string; ok?: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const nomeEx = (id?: string | null) => props.exercicios.find((e) => e.id === id)?.nome ?? "—";
  const erros = validarPrograma(p);

  const setTreino = (i: number, t: Partial<TreinoEditor>) =>
    setP((x) => ({ ...x, treinos: x.treinos.map((y, j) => (j === i ? { ...y, ...t } : y)) }));
  const setEx = (ti: number, ei: number, e: Partial<ExercicioPrescrito>) =>
    setTreino(ti, { exercicios: p.treinos[ti]!.exercicios.map((y, j) => (j === ei ? { ...y, ...e } : y)) });
  const mover = <T,>(lista: T[], i: number, d: number) => {
    const n = [...lista];
    const [x] = n.splice(i, 1);
    n.splice(Math.max(0, Math.min(n.length, i + d)), 0, x!);
    return n;
  };
  const setAero = (i: number, a: Partial<Aerobico>) =>
    setP((x) => ({ ...x, aerobicos: x.aerobicos.map((y, j) => (j === i ? { ...y, ...a } : y)) }));
  const setBloco = (ai: number, bi: number, b: Partial<BlocoAerobico>) =>
    setAero(ai, { blocos: p.aerobicos[ai]!.blocos.map((y, j) => (j === bi ? { ...y, ...b } : y)) });

  const fazer = (f: () => Promise<{ erro?: string; id?: string }>, ok: string, ir?: (id?: string) => string) =>
    iniciar(async () => {
      const r = await f();
      if (r.erro) return setMsg({ erro: r.erro });
      setMsg({ ok });
      if (ir) router.push(ir(r.id));
      else router.refresh();
    });

  const treino = p.treinos[aba];
  const rotulos = treino ? rotulosDeGrupo(treino.exercicios) : [];
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

  return (
    <>
      <div className="linha" style={{ justifyContent: "space-between", marginTop: 8 }}>
        <h1 style={{ margin: 0 }}>{p.nome || "Treino"}</h1>
        <span className="etiqueta">{props.status}</span>
      </div>
      {props.assinatura && (
        <p className="suave">
          Publicado por {props.assinatura}
          {props.publicadoEm && ` em ${new Date(props.publicadoEm).toLocaleDateString("pt-BR")}`}
        </p>
      )}

      <fieldset disabled={!editavel || pendente} style={{ border: 0, padding: 0, margin: 0 }}>
        <section className="cartao formulario" style={{ maxWidth: "100%", marginBottom: 16 }}>
          <div className="grade">
            <label>
              Nome
              <input value={p.nome} onChange={(e) => setP({ ...p, nome: e.target.value })} />
            </label>
            <label>
              Objetivo
              <input value={p.objetivo ?? ""} onChange={(e) => setP({ ...p, objetivo: e.target.value })} />
            </label>
            <label>
              Início
              <input type="date" value={p.inicio ?? ""} onChange={(e) => setP({ ...p, inicio: e.target.value })} />
            </label>
            <label>
              Fim (opcional)
              <input type="date" value={p.fim ?? ""} onChange={(e) => setP({ ...p, fim: e.target.value || null })} />
            </label>
          </div>
          <label>
            Orientações gerais
            <textarea rows={2} value={p.observacoes ?? ""} onChange={(e) => setP({ ...p, observacoes: e.target.value })} />
          </label>
        </section>

        <nav className="linha" aria-label="Treinos" style={{ marginBottom: 8 }}>
          {p.treinos.map((t, i) => (
            <button key={i} type="button" className={i === aba ? "" : "secundario"} onClick={() => setAba(i)}>
              Treino {t.nome || i + 1}
            </button>
          ))}
          {editavel && (
            <button
              type="button"
              className="secundario"
              onClick={() => {
                setP({ ...p, treinos: [...p.treinos, { nome: String.fromCharCode(65 + p.treinos.length), dias_semana: [], exercicios: [novoExercicio()] }] });
                setAba(p.treinos.length);
              }}
            >
              + Treino
            </button>
          )}
        </nav>

        {treino && (
          <section className="cartao" style={{ marginBottom: 16 }}>
            <div className="linha">
              <label>
                Nome{" "}
                <input value={treino.nome} onChange={(e) => setTreino(aba, { nome: e.target.value })} style={{ width: 80 }} />
              </label>
              <span>Dias:</span>
              {DIAS.map((d, i) => (
                <label key={d} className="check">
                  <input
                    type="checkbox"
                    checked={treino.dias_semana.includes(i)}
                    onChange={(e) =>
                      setTreino(aba, {
                        dias_semana: e.target.checked ? [...treino.dias_semana, i].sort() : treino.dias_semana.filter((x) => x !== i),
                      })
                    }
                  />
                  <span>{d}</span>
                </label>
              ))}
              {editavel && (
                <button
                  type="button"
                  className="secundario"
                  onClick={() => {
                    if (!window.confirm(`Remover o treino ${treino.nome}?`)) return;
                    setP({ ...p, treinos: p.treinos.filter((_, j) => j !== aba) });
                    setAba(0);
                  }}
                >
                  Remover treino
                </button>
              )}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>Exercício e alternativo</th>
                    <th>Método</th>
                    <th>Séries</th>
                    <th>Reps</th>
                    <th>Carga (kg)</th>
                    <th>Descanso (s)</th>
                    <th>Cadência e observação</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {treino.exercicios.map((e, i) => (
                    <tr key={i}>
                      <td>
                        <strong>{rotulos[i]}</strong>
                        {i > 0 && (
                          <label className="check" title="Feito em sequência com o anterior, sem descanso entre eles">
                            <input
                              type="checkbox"
                              checked={e.grupo > 0 && e.grupo === treino.exercicios[i - 1]!.grupo}
                              onChange={(ev) => setTreino(aba, { exercicios: alternarSequencia(treino.exercicios, i, ev.target.checked) })}
                            />
                            <span style={{ fontSize: "0.75rem" }}>junto</span>
                          </label>
                        )}
                      </td>
                      <td>
                        <SeletorExercicio valor={e.exercicio_id} opcoes={props.exercicios} onChange={(v) => setEx(aba, i, { exercicio_id: v })} vazio="Escolha..." rotulo="Exercício" />
                        <br />
                        <SeletorExercicio
                          valor={e.alternativo_id}
                          opcoes={props.exercicios}
                          onChange={(v) => setEx(aba, i, { alternativo_id: v || null })}
                          vazio="Sem alternativo"
                          rotulo="Alternativo"
                        />
                      </td>
                      <td>
                        <select value={e.metodo} onChange={(ev) => setEx(aba, i, { metodo: ev.target.value })} aria-label="Método" title={props.metodos.find((m) => m.codigo === e.metodo)?.descricao}>
                          {props.metodos.map((m) => (
                            <option key={m.codigo} value={m.codigo}>
                              {m.nome}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input type="number" min={1} max={20} value={e.series} onChange={(ev) => setEx(aba, i, { series: Number(ev.target.value) })} style={{ width: 56 }} aria-label="Séries" />
                      </td>
                      <td>
                        <input value={e.repeticoes} onChange={(ev) => setEx(aba, i, { repeticoes: ev.target.value })} style={{ width: 70 }} aria-label="Repetições" placeholder="8-12" />
                      </td>
                      <td>
                        <input
                          inputMode="decimal"
                          value={e.carga_kg == null ? "" : String(e.carga_kg).replace(".", ",")}
                          onChange={(ev) => setEx(aba, i, { carga_kg: num(ev.target.value) })}
                          style={{ width: 70 }}
                          aria-label="Carga"
                        />
                      </td>
                      <td>
                        <input type="number" min={0} max={600} step={15} value={e.descanso_s} onChange={(ev) => setEx(aba, i, { descanso_s: Number(ev.target.value) })} style={{ width: 70 }} aria-label="Descanso" />
                      </td>
                      <td>
                        <input value={e.cadencia ?? ""} onChange={(ev) => setEx(aba, i, { cadencia: ev.target.value })} placeholder="2-0-2" style={{ width: 70 }} aria-label="Cadência" />
                        <input value={e.observacoes ?? ""} onChange={(ev) => setEx(aba, i, { observacoes: ev.target.value })} placeholder="Observação" aria-label="Observação" />
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {editavel && (
                          <>
                            <button type="button" className="secundario" aria-label="Subir" onClick={() => setTreino(aba, { exercicios: mover(treino.exercicios, i, -1) })}>
                              ↑
                            </button>
                            <button type="button" className="secundario" aria-label="Descer" onClick={() => setTreino(aba, { exercicios: mover(treino.exercicios, i, 1) })}>
                              ↓
                            </button>
                            <button
                              type="button"
                              className="secundario"
                              aria-label="Duplicar"
                              onClick={() => setTreino(aba, { exercicios: [...treino.exercicios.slice(0, i + 1), { ...e, grupo: 0 }, ...treino.exercicios.slice(i + 1)] })}
                            >
                              ⧉
                            </button>
                            <button
                              type="button"
                              className="secundario"
                              aria-label="Remover"
                              onClick={() => setTreino(aba, { exercicios: alternarSequencia(treino.exercicios.filter((_, j) => j !== i), 0, false) })}
                            >
                              ✕
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editavel && (
              <button type="button" className="secundario" onClick={() => setTreino(aba, { exercicios: [...treino.exercicios, novoExercicio()] })}>
                + Exercício
              </button>
            )}
            {!editavel && (
              <ul>
                {treino.exercicios.map((e, i) => (
                  <li key={i}>
                    {rotulos[i]}. {nomeEx(e.exercicio_id)} · {descreverPrescricao(e)}
                    {e.alternativo_id && <span className="suave"> · alternativo: {nomeEx(e.alternativo_id)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="cartao" style={{ marginBottom: 16 }}>
          <h2>Planilha aeróbica</h2>
          {p.aerobicos.map((a, ai) => (
            <div key={ai} style={{ borderTop: ai ? "1px solid var(--cor-borda)" : undefined, paddingTop: 8, marginTop: 8 }}>
              <div className="linha">
                <input value={a.nome} onChange={(e) => setAero(ai, { nome: e.target.value })} placeholder="Nome" aria-label="Nome do aeróbico" />
                <select value={a.modalidade} onChange={(e) => setAero(ai, { modalidade: e.target.value })} aria-label="Modalidade">
                  {Object.entries(MODALIDADES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                {DIAS.map((d, i) => (
                  <label key={d} className="check">
                    <input
                      type="checkbox"
                      checked={a.dias_semana.includes(i)}
                      onChange={(e) => setAero(ai, { dias_semana: e.target.checked ? [...a.dias_semana, i].sort() : a.dias_semana.filter((x) => x !== i) })}
                    />
                    <span>{d}</span>
                  </label>
                ))}
                {editavel && (
                  <button type="button" className="secundario" onClick={() => setP({ ...p, aerobicos: p.aerobicos.filter((_, j) => j !== ai) })}>
                    Remover
                  </button>
                )}
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Repetições</th>
                    <th>Distância (km)</th>
                    <th>Tempo (min)</th>
                    <th>Pace (min:s/km)</th>
                    <th>Zona</th>
                    <th>Recuperação (min)</th>
                    <th>Resumo</th>
                  </tr>
                </thead>
                <tbody>
                  {a.blocos.map((b, bi) => (
                    <tr key={bi}>
                      <td>
                        <select value={b.tipo} onChange={(e) => setBloco(ai, bi, { tipo: e.target.value as BlocoAerobico["tipo"] })} aria-label="Tipo">
                          <option value="continuo">Contínuo</option>
                          <option value="intervalado">Intervalado</option>
                        </select>
                      </td>
                      <td>
                        <input inputMode="numeric" value={b.repeticoes ?? ""} disabled={b.tipo !== "intervalado"} onChange={(e) => setBloco(ai, bi, { repeticoes: num(e.target.value) })} style={{ width: 56 }} aria-label="Repetições" />
                      </td>
                      <td>
                        <input inputMode="decimal" value={b.distancia_km ?? ""} onChange={(e) => setBloco(ai, bi, { distancia_km: num(e.target.value) })} style={{ width: 70 }} aria-label="Distância" />
                      </td>
                      <td>
                        <input inputMode="decimal" value={b.tempo_min ?? ""} onChange={(e) => setBloco(ai, bi, { tempo_min: num(e.target.value) })} style={{ width: 70 }} aria-label="Tempo" />
                      </td>
                      <td>
                        <input
                          defaultValue={escreverPace(b.pace_min_km)}
                          onBlur={(e) => setBloco(ai, bi, { pace_min_km: lerPace(e.target.value) })}
                          placeholder="6:00"
                          style={{ width: 70 }}
                          aria-label="Pace"
                        />
                      </td>
                      <td>
                        <select value={b.zona ?? ""} onChange={(e) => setBloco(ai, bi, { zona: num(e.target.value) })} aria-label="Zona">
                          <option value="">—</option>
                          {[1, 2, 3, 4, 5].map((z) => (
                            <option key={z}>{z}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input inputMode="decimal" value={b.recuperacao_min ?? ""} disabled={b.tipo !== "intervalado"} onChange={(e) => setBloco(ai, bi, { recuperacao_min: num(e.target.value) })} style={{ width: 70 }} aria-label="Recuperação" />
                      </td>
                      <td className="suave">{descreverBloco(b)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {editavel && (
                <button type="button" className="secundario" onClick={() => setAero(ai, { blocos: [...a.blocos, { tipo: "continuo" }] })}>
                  + Bloco
                </button>
              )}
            </div>
          ))}
          {editavel && (
            <button
              type="button"
              className="secundario"
              style={{ marginTop: 8 }}
              onClick={() => setP({ ...p, aerobicos: [...p.aerobicos, { nome: "Aeróbico", modalidade: "corrida", dias_semana: [], blocos: [{ tipo: "continuo" }] }] })}
            >
              + Planilha aeróbica
            </button>
          )}
          <p className="suave">Informe dois entre distância, tempo e pace; o terceiro é calculado. Zonas seguem a avaliação (Karvonen).</p>
        </section>
      </fieldset>

      {editavel && erros.length > 0 && (
        <ul className="aviso">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {msg?.erro && <p className="erro" role="alert">{msg.erro}</p>}
      {msg?.ok && <p className="aviso" role="status">{msg.ok}</p>}

      <section className="cartao linha" style={{ marginBottom: 24 }}>
        {editavel && (
          <>
            <button type="button" disabled={pendente || erros.length > 0} onClick={() => fazer(() => salvarPrograma(props.id, p), "Rascunho salvo.")}>
              Salvar rascunho
            </button>
            <button
              type="button"
              disabled={pendente || validarPrograma(p, true).length > 0}
              onClick={() => {
                if (!window.confirm("Publicar para o aluno? O treino fica travado com seu nome e CREF, e o treino publicado anterior é arquivado.")) return;
                fazer(() => publicarPrograma(props.id, p), "Treino publicado.");
              }}
            >
              Publicar com meu CREF
            </button>
          </>
        )}
        {!editavel && (
          <button type="button" onClick={() => fazer(() => copiarPrograma(props.id, null), "Nova versão criada.", (id) => `/pro/programas/${id}`)}>
            Criar nova versão
          </button>
        )}
        <form
          className="linha"
          action={(f) => {
            const aluno = String(f.get("aluno") ?? "");
            if (aluno) fazer(() => copiarPrograma(props.id, aluno), "Cópia criada.", (id) => `/pro/programas/${id}`);
          }}
        >
          <select name="aluno" aria-label="Copiar para o aluno" defaultValue="">
            <option value="">Copiar para outro aluno...</option>
            {props.alunos
              .filter((a) => a.aluno_id !== props.alunoId)
              .map((a) => (
                <option key={a.aluno_id} value={a.aluno_id}>
                  {a.nome}
                </option>
              ))}
          </select>
          <button className="secundario" disabled={pendente}>
            Copiar
          </button>
        </form>
        <form
          className="linha"
          action={(f) => fazer(() => salvarComoModelo(props.id, String(f.get("nome") || p.nome), f.get("compartilhado") === "on"), "Modelo salvo (sem as cargas do aluno).")}
        >
          <input name="nome" placeholder="Nome do modelo" aria-label="Nome do modelo" />
          <label className="check">
            <input type="checkbox" name="compartilhado" />
            <span>compartilhar</span>
          </label>
          <button className="secundario" disabled={pendente}>
            Salvar como modelo
          </button>
        </form>
        {props.status !== "arquivado" && (
          <button
            type="button"
            className="secundario"
            onClick={() => {
              if (!window.confirm(editavel ? "Descartar este rascunho?" : "Arquivar este treino? O aluno deixa de vê-lo como atual.")) return;
              fazer(() => arquivarPrograma(props.id), editavel ? "Rascunho descartado." : "Treino arquivado.", () => `/pro/alunos/${props.alunoId}`);
            }}
          >
            {editavel ? "Descartar rascunho" : "Arquivar"}
          </button>
        )}
      </section>
    </>
  );
}
