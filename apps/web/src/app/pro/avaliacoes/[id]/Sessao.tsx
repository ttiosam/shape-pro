"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  avisoDeOrdem,
  BLOCOS,
  classificarPressao,
  consolidarDobra,
  MOTIVOS_INTERRUPCAO,
  type CampoTeste,
  type Conversao,
  type Sexo,
} from "@shape/protocolos";
import {
  calcularComposicaoVarios,
  calcularDerivadas,
  consolidarRespostas,
  entradaComposicao,
  respostasDoTeste,
  variaveisBase,
  type ProtocoloBanco,
  type Resposta,
  type TesteBanco,
} from "@/lib/avaliacao";
import { supabaseNavegador } from "@/lib/supabase/browser";
import {
  assinar,
  corrigir,
  interromperTeste,
  registrarLiberacao,
  salvarAnamnese,
  salvarConfigComposicao,
  salvarTeste,
} from "./acoes";

type RespostaBanco = Parameters<typeof respostasDoTeste>[0][number];

export interface AvaliacaoSessao {
  id: string;
  aluno_id: string;
  aluno_nome: string;
  status: "rascunho" | "assinada" | "substituida";
  versao: number;
  versao_anterior_id: string | null;
  motivo_correcao: string | null;
  bateria_codigo: string | null;
  anamnese_envio_id: string | null;
  protocolos_composicao: string[];
  conversao_densidade: Conversao;
  meta_percentual_gordura: number | null;
  anamnese: Record<string, unknown>;
  sexo: Sexo;
  idade: number;
  assinatura_nome: string | null;
  assinatura_cref: string | null;
  assinada_em: string | null;
  respostas: RespostaBanco[];
  resultados: { codigo: string; valor: number; unidade: string; protocolo_codigo: string }[];
  alertas: { motivo: string; mensagem: string; liberado: boolean }[];
}

const NOMES_MOTIVO: Record<string, string> = {
  parq_positivo: "PAR-Q com resposta \"sim\"",
  dor_no_peito: "Dor no peito relatada",
  pressao_hipertensao: "Pressão de repouso na faixa de hipertensão",
};

const fmt = (v: number | null | undefined, casas = 1) =>
  v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas });

const BLOCOS_DISPONIVEIS = new Set([1, 2, 3, 4]);

export function Sessao(props: {
  avaliacao: AvaliacaoSessao;
  testes: TesteBanco[];
  protocolos: ProtocoloBanco[];
  testesDaBateria: string[];
  anamneseEnviada: { respostas: Record<string, string>; parq_algum_sim: boolean | null } | null;
  respostasAnteriores: RespostaBanco[];
  blocoInicial: number;
}) {
  const { avaliacao: a } = props;
  const router = useRouter();
  const editavel = a.status === "rascunho";
  const [bloco, setBloco] = useState(BLOCOS_DISPONIVEIS.has(props.blocoInicial) ? props.blocoInicial : 1);
  const [feitos, setFeitos] = useState<number[]>(() => [...new Set(props.testes.filter((t) => a.respostas.some((r) => r.teste_codigo === t.codigo)).map((t) => t.bloco))]);
  const [mensagem, setMensagem] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  // Respostas por teste (estado local de edição).
  const [respostas, setRespostas] = useState<Record<string, Resposta[]>>(() => {
    const m: Record<string, Resposta[]> = {};
    for (const t of props.testes) {
      const atuais = respostasDoTeste(a.respostas, t.codigo);
      m[t.codigo] = atuais.length
        ? atuais
        : t.codigo === "antropometria"
          ? respostasDoTeste(props.respostasAnteriores, t.codigo).filter((r) => r.campo === "estatura")
          : [];
    }
    return m;
  });

  const testesPorBloco = (n: number) =>
    props.testes.filter((t) => t.bloco === n && (props.testesDaBateria.length === 0 || props.testesDaBateria.includes(t.codigo) || n <= 4));

  const antropometria = props.testes.find((t) => t.codigo === "antropometria");
  const valoresAntropo = antropometria ? consolidarRespostas(antropometria.campos, respostas.antropometria ?? []) : {};

  function irPara(n: number) {
    const aviso = avisoDeOrdem(feitos, n);
    if (aviso && !window.confirm(aviso)) return;
    setBloco(n);
    setMensagem(null);
  }

  function aposSalvar(r: { erro?: string; motivos?: string[] }, n: number) {
    if (r.erro) setMensagem({ tipo: "erro", texto: r.erro });
    else {
      setMensagem({ tipo: "ok", texto: "Salvo." });
      setFeitos((f) => (f.includes(n) ? f : [...f, n]));
      router.refresh();
    }
  }

  const salvar = (teste: TesteBanco) =>
    iniciar(async () => aposSalvar(await salvarTeste(a.id, teste.codigo, respostas[teste.codigo] ?? []), teste.bloco));

  const alertasAbertos = a.alertas.filter((x) => !x.liberado);

  return (
    <>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <div>
          <h1>Avaliação de {a.aluno_nome}</h1>
          <p className="suave">
            {a.idade} anos · {a.sexo} · versão {a.versao} · {a.status}
            {a.bateria_codigo && ` · bateria ${a.bateria_codigo}`}
            {a.motivo_correcao && ` · correção: ${a.motivo_correcao}`}
          </p>
        </div>
      </div>

      {alertasAbertos.length > 0 && (
        <section className="consentimento-saude" role="alert">
          <strong>Encaminhar para avaliação médica antes de testes de esforço</strong>
          <ul>
            {alertasAbertos.map((x) => (
              <li key={x.motivo}>{NOMES_MOTIVO[x.motivo] ?? x.motivo}</li>
            ))}
          </ul>
          <p className="suave">Testes máximos (Cooper, 1RM, sprints e saltos) ficam bloqueados até registrar a liberação médica.</p>
          {editavel && <FormLiberacao avaliacao={a} aoSalvar={(r) => aposSalvar(r, 0)} />}
        </section>
      )}

      <nav className="linha" aria-label="Blocos da sessão" style={{ margin: "16px 0" }}>
        {BLOCOS.map((b) => (
          <button
            key={b.numero}
            type="button"
            className={b.numero === bloco ? "" : "secundario"}
            disabled={!BLOCOS_DISPONIVEIS.has(b.numero)}
            title={BLOCOS_DISPONIVEIS.has(b.numero) ? b.nome : "Disponível na próxima etapa"}
            onClick={() => irPara(b.numero)}
          >
            {b.numero}. {b.nome}
            {feitos.includes(b.numero) ? " ✓" : ""}
          </button>
        ))}
      </nav>

      {mensagem && (
        <p className={mensagem.tipo === "erro" ? "erro" : "aviso"} role="status">
          {mensagem.texto}
        </p>
      )}

      <fieldset disabled={!editavel || pendente} style={{ border: 0, padding: 0, margin: 0 }}>
        {bloco === 1 && (
          <BlocoAnamnese
            avaliacao={a}
            anamneseEnviada={props.anamneseEnviada}
            aoSalvar={(dados) => iniciar(async () => aposSalvar(await salvarAnamnese(a.id, dados), 1))}
          />
        )}

        {(bloco === 2 || bloco === 3) &&
          testesPorBloco(bloco).map((t) => (
            <FormTeste
              key={t.codigo}
              avaliacaoId={a.id}
              teste={t}
              respostas={respostas[t.codigo] ?? []}
              onChange={(r) => setRespostas((m) => ({ ...m, [t.codigo]: r }))}
              onSalvar={() => salvar(t)}
              extra={<Calculados teste={t} respostas={respostas[t.codigo] ?? []} avaliacao={a} antropo={valoresAntropo} />}
            />
          ))}

        {bloco === 4 && (
          <BlocoComposicao
            avaliacao={a}
            testes={testesPorBloco(4)}
            protocolos={props.protocolos}
            respostas={respostas}
            antropo={valoresAntropo}
            setRespostas={(codigo, r) => setRespostas((m) => ({ ...m, [codigo]: r }))}
            onSalvarTeste={salvar}
            onSalvarConfig={(p, c, meta) =>
              iniciar(async () => {
                const r = await salvarConfigComposicao(a.id, p, c, meta);
                if (r.erro) return aposSalvar(r, 4);
                aposSalvar(await salvarTeste(a.id, "dobras_cutaneas", respostas.dobras_cutaneas ?? []), 4);
              })
            }
          />
        )}

        {testesPorBloco(bloco).length === 0 && bloco !== 1 && (
          <p className="suave">Nenhum teste deste bloco foi aprovado pelo responsável técnico ainda.</p>
        )}
      </fieldset>

      <Rodape avaliacao={a} pendente={pendente} iniciar={iniciar} setMensagem={setMensagem} />
    </>
  );
}

/* ------------------------------------------------------------------ */

function chaveCampo(r: { campo: string; lado?: string; tentativa?: number }) {
  return `${r.campo}|${r.lado ?? ""}|${r.tentativa ?? 1}`;
}

function FormTeste(props: {
  avaliacaoId: string;
  teste: TesteBanco;
  respostas: Resposta[];
  onChange: (r: Resposta[]) => void;
  onSalvar: () => void;
  extra?: React.ReactNode;
}) {
  const { teste: t } = props;
  const [textos, setTextos] = useState<Record<string, string>>(() =>
    Object.fromEntries(props.respostas.map((r) => [chaveCampo(r), String(r.valor).replace(".", ",")])),
  );
  const [confirmados, setConfirmados] = useState<Set<string>>(
    () => new Set(props.respostas.filter((r) => r.confirmado).map(chaveCampo)),
  );
  const [interrompendo, setInterrompendo] = useState(false);

  function atualizar(novosTextos: Record<string, string>, novosConfirmados: Set<string>) {
    setTextos(novosTextos);
    setConfirmados(novosConfirmados);
    const lista: Resposta[] = [];
    for (const [k, txt] of Object.entries(novosTextos)) {
      const v = Number(txt.replace(",", "."));
      if (txt.trim() === "" || !Number.isFinite(v)) continue;
      const [campo, lado, tentativa] = k.split("|");
      lista.push({ campo: campo!, lado: (lado ?? "") as Resposta["lado"], tentativa: Number(tentativa), valor: v, confirmado: novosConfirmados.has(k) });
    }
    props.onChange(lista);
  }

  return (
    <section className="cartao" style={{ marginBottom: 16 }}>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>
          {t.nome} {t.maximo && <span className="etiqueta">teste máximo</span>}
        </h2>
        <div className="linha">
          <button type="button" className="secundario" onClick={() => setInterrompendo((x) => !x)}>
            Interromper teste
          </button>
          <button type="button" onClick={props.onSalvar}>
            Salvar
          </button>
        </div>
      </div>
      <p className="suave">{t.instrucoes}</p>
      {interrompendo && <FormInterrupcao avaliacaoId={props.avaliacaoId} teste={t.codigo} fechar={() => setInterrompendo(false)} />}
      <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
        {t.campos.map((c) => (
          <CampoNumerico
            key={c.codigo}
            campo={c}
            textos={textos}
            confirmados={confirmados}
            onTexto={(k, v) => atualizar({ ...textos, [k]: v }, confirmados)}
            onConfirmar={(k, ok) => {
              const n = new Set(confirmados);
              if (ok) n.add(k);
              else n.delete(k);
              atualizar(textos, n);
            }}
          />
        ))}
      </div>
      {props.extra}
    </section>
  );
}

function CampoNumerico(props: {
  campo: CampoTeste;
  textos: Record<string, string>;
  confirmados: Set<string>;
  onTexto: (k: string, v: string) => void;
  onConfirmar: (k: string, ok: boolean) => void;
}) {
  const c = props.campo;
  const lados = c.lados ? (["D", "E"] as const) : ([""] as const);
  const tentativas = Array.from({ length: c.tentativas }, (_, i) => i + 1);
  const ehDobra = c.unidade === "mm" && c.tentativas === 3;
  return (
    <div>
      <div>
        <strong>{c.rotulo}</strong> <span className="suave">({c.unidade || "—"})</span>
        {c.opcional && <span className="suave"> · opcional</span>}
      </div>
      {lados.map((lado) => {
        const valores = tentativas
          .map((n) => Number((props.textos[`${c.codigo}|${lado}|${n}`] ?? "").replace(",", ".")))
          .filter((v) => Number.isFinite(v) && v !== 0);
        const dobra = ehDobra && valores.length ? consolidarDobra(valores) : null;
        return (
          <div key={lado} className="linha" style={{ marginTop: 4 }}>
            {lado && <span className="etiqueta">{lado === "D" ? "Direito" : "Esquerdo"}</span>}
            {tentativas.map((n) => {
              const k = `${c.codigo}|${lado}|${n}`;
              const txt = props.textos[k] ?? "";
              const v = Number(txt.replace(",", "."));
              const fora = txt.trim() !== "" && Number.isFinite(v) && (v < c.faixa.min || v > c.faixa.max);
              return (
                <span key={k} style={{ display: "inline-grid", gap: 2 }}>
                  <input
                    inputMode="decimal"
                    aria-label={`${c.rotulo}${lado ? ` ${lado}` : ""}${c.tentativas > 1 ? ` tentativa ${n}` : ""}`}
                    value={txt}
                    onChange={(e) => props.onTexto(k, e.target.value)}
                    style={{ width: 86, borderColor: fora ? "var(--cor-alerta)" : undefined }}
                  />
                  {fora && (
                    <label className="check aviso" style={{ fontSize: "0.8rem" }}>
                      <input type="checkbox" checked={props.confirmados.has(k)} onChange={(e) => props.onConfirmar(k, e.target.checked)} />
                      <span>
                        Fora de {c.faixa.min}–{c.faixa.max}. Confirmar
                      </span>
                    </label>
                  )}
                </span>
              );
            })}
            {dobra && (
              <span className={dobra.alerta ? "aviso" : "suave"}>
                mediana {fmt(dobra.valor)} mm{dobra.alerta ? ` · diferença de ${fmt(dobra.amplitude)} mm: meça de novo` : ""}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Calculados({
  teste,
  respostas,
  avaliacao,
  antropo,
}: {
  teste: TesteBanco;
  respostas: Resposta[];
  avaliacao: AvaliacaoSessao;
  antropo: Record<string, number>;
}) {
  const valores = consolidarRespostas(teste.campos, respostas);
  const derivadas = calcularDerivadas(teste.derivadas, {
    ...variaveisBase({ idade: avaliacao.idade, sexo: avaliacao.sexo, massa: antropo.massa, estatura: antropo.estatura }),
    ...valores,
  });
  const pa = teste.codigo === "sinais_repouso" && valores.pas != null && valores.pad != null ? classificarPressao(valores.pas, valores.pad) : null;
  if (!derivadas.length && !pa) return null;
  return (
    <div className="linha" style={{ marginTop: 12 }}>
      {pa && (
        <span className={pa.hipertensao ? "etiqueta aviso" : "etiqueta"}>
          Média {Math.round(valores.pas!)}/{Math.round(valores.pad!)} mmHg · {pa.rotulo} (tabela pendente de aprovação)
        </span>
      )}
      {derivadas.map((d) => (
        <span key={d.codigo} className="etiqueta">
          {teste.derivadas.find((x) => x.codigo === d.codigo)?.rotulo}: {fmt(d.valor, 2)} {d.unidade}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

const REGIOES_DOR = [
  "Cabeça/pescoço", "Ombro D", "Ombro E", "Cotovelo D", "Cotovelo E", "Punho/mão D", "Punho/mão E",
  "Coluna torácica", "Lombar", "Quadril D", "Quadril E", "Joelho D", "Joelho E", "Tornozelo/pé D", "Tornozelo/pé E",
];

function BlocoAnamnese({
  avaliacao,
  anamneseEnviada,
  aoSalvar,
}: {
  avaliacao: AvaliacaoSessao;
  anamneseEnviada: { respostas: Record<string, string>; parq_algum_sim: boolean | null } | null;
  aoSalvar: (dados: Record<string, unknown>) => void;
}) {
  const env = anamneseEnviada?.respostas ?? {};
  const [d, setD] = useState<Record<string, unknown>>(() => ({
    experiencia_treino: env.experiencia_treino === "sim",
    parq_algum_sim: anamneseEnviada?.parq_algum_sim ?? false,
    dor_no_peito: env.parq_dor_peito === "sim",
    ...avaliacao.anamnese,
  }));
  const dores = (d.dores as { local: string; intensidade: number }[] | undefined) ?? [];
  const set = (k: string, v: unknown) => setD((x) => ({ ...x, [k]: v }));
  const texto = (k: string, rotulo: string, longo = false) => (
    <label>
      {rotulo}
      {longo ? (
        <textarea rows={2} value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
      ) : (
        <input value={String(d[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
      )}
    </label>
  );
  const simNao = (k: string, rotulo: string) => (
    <label className="check">
      <input type="checkbox" checked={Boolean(d[k])} onChange={(e) => set(k, e.target.checked)} />
      <span>{rotulo}</span>
    </label>
  );

  return (
    <section className="cartao formulario" style={{ maxWidth: "100%" }}>
      <h2>Anamnese</h2>
      {anamneseEnviada && <p className="suave">Pré-preenchido com a anamnese respondida pelo aluno. Revise e complete.</p>}
      <div className="grade">
        {texto("doencas", "Doenças diagnosticadas", true)}
        {texto("cirurgias", "Cirurgias", true)}
        {texto("medicamentos", "Medicamentos em uso", true)}
        {texto("alergias", "Alergias")}
        {texto("lesoes", "Lesões anteriores", true)}
        {texto("suplementos", "Suplementos em uso")}
      </div>

      <div>
        <strong>Dores atuais</strong> <span className="suave">toque na região e defina a intensidade (0 a 10)</span>
        <div className="linha" style={{ marginTop: 8 }}>
          {REGIOES_DOR.map((r) => {
            const marcada = dores.some((x) => x.local === r);
            return (
              <button
                key={r}
                type="button"
                className={marcada ? "" : "secundario"}
                onClick={() => set("dores", marcada ? dores.filter((x) => x.local !== r) : [...dores, { local: r, intensidade: 5 }])}
              >
                {r}
              </button>
            );
          })}
        </div>
        {dores.map((x) => (
          <label key={x.local} className="linha">
            <span style={{ minWidth: 140 }}>{x.local}</span>
            <input
              type="range"
              min={0}
              max={10}
              value={x.intensidade}
              onChange={(e) => set("dores", dores.map((y) => (y.local === x.local ? { ...y, intensidade: Number(e.target.value) } : y)))}
            />
            <strong>{x.intensidade}</strong>
          </label>
        ))}
      </div>

      <div className="grade">
        {simNao("historico_familiar_cardio", "Histórico familiar de doença cardiovascular")}
        {simNao("experiencia_treino", "Tem experiência de treino (libera 1RM)")}
        {simNao("parq_algum_sim", "PAR-Q com alguma resposta \"sim\"")}
        {simNao("dor_no_peito", "Relata dor no peito")}
        {simNao("tabagismo", "Tabagismo")}
      </div>
      <div className="grade">
        <label>
          Sono (horas por noite)
          <input inputMode="decimal" value={String(d.sono_horas ?? "")} onChange={(e) => set("sono_horas", e.target.value)} />
        </label>
        <label>
          Qualidade do sono
          <select value={String(d.sono_qualidade ?? "")} onChange={(e) => set("sono_qualidade", e.target.value)}>
            <option value="">—</option>
            <option>Boa</option>
            <option>Regular</option>
            <option>Ruim</option>
          </select>
        </label>
        <label>
          Álcool
          <select value={String(d.alcool ?? "")} onChange={(e) => set("alcool", e.target.value)}>
            <option value="">—</option>
            <option>Não bebe</option>
            <option>Ocasional</option>
            <option>Semanal</option>
            <option>Diário</option>
          </select>
        </label>
        <label>
          Estresse (0 a 10): <strong>{String(d.estresse ?? "—")}</strong>
          <input type="range" min={0} max={10} value={Number(d.estresse ?? 0)} onChange={(e) => set("estresse", Number(e.target.value))} />
        </label>
      </div>
      {texto("alimentacao", "Alimentação geral", true)}
      {avaliacao.sexo === "feminino" && (
        <div className="grade">
          {simNao("gestacao", "Gestação (opcional)")}
          {texto("fase_ciclo", "Fase do ciclo menstrual (opcional)")}
        </div>
      )}
      {texto("observacoes", "Observações", true)}
      <button type="button" onClick={() => aoSalvar(d)}>
        Salvar anamnese
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function BlocoComposicao(props: {
  avaliacao: AvaliacaoSessao;
  testes: TesteBanco[];
  protocolos: ProtocoloBanco[];
  respostas: Record<string, Resposta[]>;
  antropo: Record<string, number>;
  setRespostas: (codigo: string, r: Resposta[]) => void;
  onSalvarTeste: (t: TesteBanco) => void;
  onSalvarConfig: (protocolos: string[], conversao: Conversao, meta: number | null) => void;
}) {
  const a = props.avaliacao;
  const [escolhidos, setEscolhidos] = useState<string[]>(a.protocolos_composicao.filter((c) => props.protocolos.some((p) => p.codigo === c)));
  const [conversao, setConversao] = useState<Conversao>(a.conversao_densidade);
  const [meta, setMeta] = useState<string>(a.meta_percentual_gordura ? String(a.meta_percentual_gordura) : "");
  const dobrasTeste = props.testes.find((t) => t.codigo === "dobras_cutaneas");
  const bia = props.testes.find((t) => t.codigo === "bioimpedancia");
  const dobras = dobrasTeste ? consolidarRespostas(dobrasTeste.campos, props.respostas.dobras_cutaneas ?? []) : {};

  const calculo = useMemo(() => {
    const entrada = entradaComposicao({ sexo: a.sexo, idade: a.idade, antropometria: props.antropo, dobras });
    if (!entrada) return null;
    const ps = props.protocolos.filter((p) => escolhidos.includes(p.codigo));
    return calcularComposicaoVarios(ps, entrada, conversao, Number(meta.replace(",", ".")) || null);
  }, [a.sexo, a.idade, props.antropo, dobras, props.protocolos, escolhidos, conversao, meta]);

  // Medidas exigidas pelos protocolos escolhidos (as comuns aparecem uma vez).
  const exigidas = new Set<string>(
    props.protocolos
      .filter((p) => escolhidos.includes(p.codigo))
      .flatMap((p) => p.variantes.filter((v) => v.sexo === a.sexo).flatMap((v) => v.dobrasSomadas)),
  );

  return (
    <>
      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2>Protocolos</h2>
        {props.protocolos.length === 0 && <p className="aviso">Nenhum protocolo de composição foi aprovado pelo responsável técnico.</p>}
        <div className="linha">
          {props.protocolos.map((p) => (
            <label key={p.codigo} className="check">
              <input
                type="checkbox"
                checked={escolhidos.includes(p.codigo)}
                onChange={(e) => setEscolhidos((x) => (e.target.checked ? [...x, p.codigo] : x.filter((c) => c !== p.codigo)))}
              />
              <span>{p.nome}</span>
            </label>
          ))}
        </div>
        <div className="linha" style={{ marginTop: 8 }}>
          <label>
            Conversão
            <select value={conversao} onChange={(e) => setConversao(e.target.value as Conversao)}>
              <option value="siri">Siri (1961)</option>
              <option value="brozek">Brozek (1963)</option>
            </select>
          </label>
          <label>
            Meta de % de gordura (opcional)
            <input inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} style={{ width: 100 }} />
          </label>
          <button type="button" onClick={() => props.onSalvarConfig(escolhidos, conversao, Number(meta.replace(",", ".")) || null)}>
            Salvar protocolos e recalcular
          </button>
        </div>
        {exigidas.size > 0 && <p className="suave">Dobras pedidas: {[...exigidas].join(", ")}</p>}
      </section>

      {dobrasTeste && (
        <FormTeste
          avaliacaoId={a.id}
          teste={{ ...dobrasTeste, campos: dobrasTeste.campos.filter((c) => exigidas.size === 0 || exigidas.has(c.codigo)) }}
          respostas={props.respostas.dobras_cutaneas ?? []}
          onChange={(r) => props.setRespostas("dobras_cutaneas", r)}
          onSalvar={() => props.onSalvarTeste(dobrasTeste)}
        />
      )}

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2>Resultado por protocolo</h2>
        {!calculo && <p className="suave">Registre massa e estatura no bloco 3 para calcular.</p>}
        {calculo && (
          <table>
            <thead>
              <tr>
                <th>Protocolo</th>
                <th>% gordura</th>
                <th>Massa gorda</th>
                <th>Massa magra</th>
                <th>Peso para a meta</th>
              </tr>
            </thead>
            <tbody>
              {calculo.linhas.map((l) => (
                <tr key={l.protocolo}>
                  <td>
                    {l.nome}
                    {l.avisos.map((x) => (
                      <div key={x} className="aviso">
                        {x}
                      </div>
                    ))}
                  </td>
                  {l.erro ? (
                    <td colSpan={4} className="suave">
                      {l.erro}
                    </td>
                  ) : (
                    <>
                      <td>{fmt(l.percentualGordura)}%</td>
                      <td>{fmt(l.massaGordaKg)} kg</td>
                      <td>{fmt(l.massaMagraKg)} kg</td>
                      <td>{l.pesoMetaKg ? `${fmt(l.pesoMetaKg)} kg` : "—"}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="suave">Bioimpedância é registrada à parte e nunca é comparada com dobras.</p>
      </section>

      {bia && (
        <FormTeste
          avaliacaoId={a.id}
          teste={bia}
          respostas={props.respostas.bioimpedancia ?? []}
          onChange={(r) => props.setRespostas("bioimpedancia", r)}
          onSalvar={() => props.onSalvarTeste(bia)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

function FormLiberacao({ avaliacao, aoSalvar }: { avaliacao: AvaliacaoSessao; aoSalvar: (r: { erro?: string }) => void }) {
  const [enviando, setEnviando] = useState(false);
  async function enviar(form: FormData) {
    setEnviando(true);
    try {
      const arquivo = form.get("documento") as File | null;
      if (!arquivo || arquivo.size === 0) return aoSalvar({ erro: "Anexe o documento da liberação." });
      const ext = arquivo.name.split(".").pop()?.toLowerCase() ?? "pdf";
      const caminho = `${avaliacao.aluno_id}/liberacao/${crypto.randomUUID()}.${ext}`;
      const up = await supabaseNavegador().storage.from("saude").upload(caminho, arquivo, { upsert: false });
      if (up.error) return aoSalvar({ erro: `Falha ao enviar o documento: ${up.error.message}` });
      aoSalvar(
        await registrarLiberacao(avaliacao.id, {
          data: String(form.get("data")),
          medico: String(form.get("medico")),
          crm: String(form.get("crm")),
          documentoPath: caminho,
        }),
      );
    } finally {
      setEnviando(false);
    }
  }
  return (
    <details>
      <summary>Registrar liberação médica</summary>
      <form action={enviar} className="formulario" style={{ marginTop: 8 }}>
        <label>
          Data da liberação
          <input type="date" name="data" required />
        </label>
        <label>
          Nome do médico
          <input name="medico" required minLength={3} />
        </label>
        <label>
          CRM com UF
          <input name="crm" required placeholder="12345/CE" />
        </label>
        <label>
          Documento (PDF ou foto)
          <input type="file" name="documento" accept="application/pdf,image/*" required />
        </label>
        <button disabled={enviando}>{enviando ? "Enviando..." : "Registrar liberação"}</button>
      </form>
    </details>
  );
}

function FormInterrupcao({ avaliacaoId, teste, fechar }: { avaliacaoId: string; teste: string; fechar: () => void }) {
  const [erro, setErro] = useState<string | null>(null);
  return (
    <form
      className="linha cartao"
      action={async (f) => {
        const r = await interromperTeste(avaliacaoId, teste, String(f.get("motivo")), String(f.get("obs") ?? ""));
        if (r.erro) setErro(r.erro);
        else fechar();
      }}
    >
      <select name="motivo" required aria-label="Motivo da interrupção">
        {MOTIVOS_INTERRUPCAO.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <input name="obs" placeholder="Observação" />
      <button>Registrar interrupção</button>
      {erro && <span className="erro">{erro}</span>}
    </form>
  );
}

function Rodape({
  avaliacao: a,
  pendente,
  iniciar,
  setMensagem,
}: {
  avaliacao: AvaliacaoSessao;
  pendente: boolean;
  iniciar: (f: () => Promise<void>) => void;
  setMensagem: (m: { tipo: "erro" | "ok"; texto: string } | null) => void;
}) {
  const router = useRouter();
  if (a.status === "rascunho") {
    return (
      <section className="cartao" style={{ marginTop: 24 }}>
        <p>Ao assinar, a avaliação fica travada com seu nome, CREF, data e hora. Correções depois criam uma nova versão.</p>
        <button
          type="button"
          disabled={pendente}
          onClick={() => {
            if (!window.confirm("Assinar e travar esta avaliação?")) return;
            iniciar(async () => {
              const r = await assinar(a.id);
              if (r.erro) setMensagem({ tipo: "erro", texto: r.erro });
              else router.refresh();
            });
          }}
        >
          Assinar avaliação
        </button>
      </section>
    );
  }
  return (
    <section className="cartao" style={{ marginTop: 24 }}>
      <p>
        Assinada por {a.assinatura_nome} · CREF {a.assinatura_cref} · {a.assinada_em ? new Date(a.assinada_em).toLocaleString("pt-BR") : ""}
      </p>
      {a.status === "assinada" && (
        <form
          className="linha"
          action={(f) =>
            iniciar(async () => {
              const r = await corrigir(a.id, String(f.get("motivo") ?? ""));
              if (r.erro) setMensagem({ tipo: "erro", texto: r.erro });
              else router.push(`/pro/avaliacoes/${r.id}`);
            })
          }
        >
          <input name="motivo" required minLength={5} placeholder="Motivo da correção" />
          <button className="secundario">Corrigir (nova versão)</button>
        </form>
      )}
    </section>
  );
}
