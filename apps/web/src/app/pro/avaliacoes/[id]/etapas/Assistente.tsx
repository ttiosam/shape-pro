"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  consolidarDobra,
  DOBRAS,
  nomeMedida,
  PONTOS_ANATOMICOS,
  type CampoTeste,
  type Conversao,
  type Dobra,
  type Sexo,
  type Vista,
} from "@shape/protocolos";
import {
  calcularComposicaoVarios,
  consolidarRespostas,
  entradaComposicao,
  respostasDoTeste,
  type ProtocoloBanco,
  type Resposta,
  type TesteBanco,
} from "@/lib/avaliacao";
import {
  dataHoraBR,
  deDataHoraLocal,
  ETAPAS,
  GRUPOS_PERIMETROS,
  idadeEm,
  indicadoresComposicao,
  NOME_ORIGEM,
  num,
  ORIENTACOES_FOTO,
  paraDataHoraLocal,
  progressoEtapas,
  ROTULO_PERIMETRO,
  VISTAS_FOTO,
  type NumeroEtapa,
  type StatusEtapa,
} from "@/lib/avaliacao-fisica";
import { armazenamentoIndexedDB, armazenamentoMemoria, FilaOffline, type Executor } from "@/lib/offline";
import { supabaseNavegador } from "@/lib/supabase/browser";
import {
  assinar,
  removerFoto,
  salvarConfigComposicao,
  salvarDadosBasicos,
  salvarObservacoes,
  salvarPostural,
  salvarTeste,
} from "../acoes";
import { BlocoPostural, type FotoAvaliacao, type FotoPendente, type Postural } from "../BlocoPostural";
import { enviarFoto } from "../fotos";
import type { AvaliacaoSessao } from "../Sessao";
import { textoRegistro } from "@/lib/regras";

const EXECUTORES: Record<string, Executor> = {
  salvarTeste: salvarTeste as Executor,
  salvarDadosBasicos: salvarDadosBasicos as Executor,
  salvarObservacoes: salvarObservacoes as Executor,
  salvarConfigComposicao: salvarConfigComposicao as Executor,
  salvarPostural: salvarPostural as Executor,
  enviarFoto: enviarFoto as Executor,
};

export interface Identificacao {
  aluno_nome: string;
  data_nascimento: string | null;
  profissional_nome: string;
  profissional_cref: string | null;
}

type Textos = Record<string, string>;
type Salvamento = { estado: "ocioso" | "salvando" | "salvo" | "offline" | "erro"; texto?: string };

const chave = (campo: string, lado = "", tentativa = 1) => `${campo}|${lado}|${tentativa}`;
const paraNumero = (t: string) => Number(t.trim().replace(",", "."));

function textosDe(respostas: readonly Resposta[]): Textos {
  return Object.fromEntries(respostas.map((r) => [chave(r.campo, r.lado ?? "", r.tentativa ?? 1), String(r.valor).replace(".", ",")]));
}

/** Respostas válidas para gravar: números dentro da faixa ou confirmados. As demais ficam pendentes. */
function respostasDe(campos: readonly CampoTeste[], textos: Textos, confirmados: Set<string>) {
  const validas: Resposta[] = [];
  const pendentes: string[] = [];
  for (const [k, txt] of Object.entries(textos)) {
    if (!txt.trim()) continue;
    const [campo, lado, tentativa] = k.split("|");
    const c = campos.find((x) => x.codigo === campo);
    const v = paraNumero(txt);
    if (!c || !Number.isFinite(v)) {
      pendentes.push(`${c?.rotulo ?? campo}: "${txt}" não é um número`);
      continue;
    }
    const fora = v < c.faixa.min || v > c.faixa.max;
    if (fora && !confirmados.has(k)) {
      pendentes.push(`${c.rotulo}: ${txt} ${c.unidade} fora da faixa, confirme`);
      continue;
    }
    validas.push({ campo: campo!, lado: (lado ?? "") as Resposta["lado"], tentativa: Number(tentativa) || 1, valor: v, confirmado: fora });
  }
  return { validas, pendentes };
}

const ICONE: Record<StatusEtapa, string> = { completa: "✓", parcial: "◐", vazia: "○" };

export function Assistente(props: {
  avaliacao: AvaliacaoSessao & { realizada_em: string; observacoes: string | null };
  identificacao: Identificacao | null;
  testes: TesteBanco[];
  protocolos: ProtocoloBanco[];
  /** Todos os protocolos de dobras do catálogo (aprovados ou não), na ordem de exibição. */
  catalogoDobras: { codigo: string; nome: string; populacao: string }[];
  anterior: { id: string; realizada_em: string; respostas: AvaliacaoSessao["respostas"]; fotos: FotoAvaliacao[] } | null;
  etapaInicial: number;
}) {
  const a = props.avaliacao;
  const router = useRouter();
  const editavel = a.status === "rascunho";
  const [etapa, setEtapa] = useState<NumeroEtapa>(
    (ETAPAS.some((e) => e.numero === props.etapaInicial) ? props.etapaInicial : 1) as NumeroEtapa,
  );
  const [pendente, iniciar] = useTransition();
  const [salvamento, setSalvamento] = useState<Salvamento>({ estado: "ocioso" });
  const [erro, setErro] = useState<string | null>(null);

  const teste = (codigo: string) => props.testes.find((t) => t.codigo === codigo);
  const antropo = teste("antropometria");
  const dobrasT = teste("dobras_cutaneas");
  const bia = teste("bioimpedancia");

  /* ---------------- fila offline ---------------- */
  const [fila] = useState(
    () => new FilaOffline(typeof indexedDB === "undefined" ? armazenamentoMemoria() : armazenamentoIndexedDB(), EXECUTORES),
  );
  const [online, setOnline] = useState(true);
  const [naFila, setNaFila] = useState(0);
  const [fotosPendentes, setFotosPendentes] = useState<FotoPendente[]>([]);

  const contarFila = useCallback(async () => {
    const itens = await fila.pendentes(a.id);
    setNaFila(itens.length);
    setFotosPendentes(
      itens.filter((i) => i.tipo === "enviarFoto").map((i) => ({ vista: String(i.args[2]), url: URL.createObjectURL(i.args[3] as Blob) })),
    );
    return itens;
  }, [fila, a.id]);

  const sincronizar = useCallback(async () => {
    const r = await fila.sincronizar();
    await contarFila();
    if (r.falhas.length) setErro(`Algumas alterações guardadas no aparelho foram recusadas: ${r.falhas.map((f) => f.erro).join("; ")}`);
    if (r.enviados > 0) {
      setSalvamento({ estado: "salvo", texto: `${r.enviados} alteração(ões) feitas sem internet foram enviadas.` });
      router.refresh();
    }
  }, [fila, contarFila, router]);

  /* ---------------- estado de edição ---------------- */
  const inicial = (codigo: string) => respostasDoTeste(a.respostas, codigo);
  const [textos, setTextos] = useState<Record<string, Textos>>(() => {
    const ant = inicial("antropometria");
    // Altura da última avaliação como ponto de partida (o profissional confere).
    const estaturaAnterior = props.anterior ? respostasDoTeste(props.anterior.respostas, "antropometria").filter((r) => r.campo === "estatura") : [];
    return {
      antropometria: textosDe(ant.length ? ant : estaturaAnterior),
      dobras_cutaneas: textosDe(inicial("dobras_cutaneas")),
      bioimpedancia: textosDe(inicial("bioimpedancia")),
    };
  });
  const [confirmados, setConfirmados] = useState<Record<string, Set<string>>>(() => ({
    antropometria: new Set(inicial("antropometria").filter((r) => r.confirmado).map((r) => chave(r.campo, r.lado, r.tentativa))),
    dobras_cutaneas: new Set(inicial("dobras_cutaneas").filter((r) => r.confirmado).map((r) => chave(r.campo, r.lado, r.tentativa))),
    bioimpedancia: new Set(inicial("bioimpedancia").filter((r) => r.confirmado).map((r) => chave(r.campo, r.lado, r.tentativa))),
  }));
  const [realizadaEm, setRealizadaEm] = useState(paraDataHoraLocal(a.realizada_em));
  const [sexo, setSexo] = useState<Sexo>(a.sexo);
  const [protocolo, setProtocolo] = useState<string>(a.protocolos_composicao.find((c) => props.protocolos.some((p) => p.codigo === c)) ?? "");
  const [conversao, setConversao] = useState<Conversao>(a.conversao_densidade);
  const [observacoes, setObservacoes] = useState(a.observacoes ?? "");
  const [conferido, setConferido] = useState(false);

  const nascimento = props.identificacao?.data_nascimento ?? null;
  const idade = nascimento && realizadaEm ? idadeEm(nascimento, deDataHoraLocal(realizadaEm)) : a.idade;

  const valores = useMemo(() => {
    const de = (t: TesteBanco | undefined, codigo: string) =>
      t ? consolidarRespostas(t.campos, respostasDe(t.campos, textos[codigo] ?? {}, confirmados[codigo] ?? new Set()).validas) : {};
    return { antropometria: de(antropo, "antropometria"), dobras: de(dobrasT, "dobras_cutaneas"), bia: de(bia, "bioimpedancia") };
  }, [textos, confirmados, antropo, dobrasT, bia]);

  /* ---------------- salvamento automático ---------------- */
  const executar = useCallback(
    async (tipo: string, args: unknown[]) => {
      setSalvamento({ estado: "salvando" });
      const r = await fila.executar(a.id, tipo, args);
      await contarFila();
      if (r.erro) {
        setSalvamento({ estado: "erro" });
        setErro(r.erro);
      } else if (r.offline) {
        setSalvamento({ estado: "offline", texto: "Sem conexão: guardado neste aparelho e enviado quando a internet voltar." });
      } else {
        setErro(null);
        setSalvamento({ estado: "salvo", texto: `Salvo às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` });
      }
      return r;
    },
    [fila, a.id, contarFila],
  );

  const temporizadores = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const agendar = useCallback(
    (nome: string, fn: () => void, ms = 1200) => {
      if (!editavel) return;
      clearTimeout(temporizadores.current[nome]);
      temporizadores.current[nome] = setTimeout(fn, ms);
    },
    [editavel],
  );
  // Salva o que estiver agendado antes de sair da página.
  useEffect(() => {
    const t = temporizadores.current;
    return () => Object.values(t).forEach(clearTimeout);
  }, []);

  function salvarTesteAgora(codigo: string, t: TesteBanco | undefined) {
    if (!t) return;
    const { validas } = respostasDe(t.campos, textos[codigo] ?? {}, confirmados[codigo] ?? new Set());
    return executar("salvarTeste", [a.id, codigo, validas]);
  }

  function alterarTexto(codigo: string, t: TesteBanco | undefined, k: string, v: string) {
    setTextos((m) => ({ ...m, [codigo]: { ...m[codigo], [k]: v } }));
  }
  function alterarConfirmado(codigo: string, k: string, ok: boolean) {
    setConfirmados((m) => {
      const n = new Set(m[codigo]);
      if (ok) n.add(k);
      else n.delete(k);
      return { ...m, [codigo]: n };
    });
  }

  // Autosave por teste: dispara 1,2 s depois da última alteração.
  const primeiraVez = useRef(true);
  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false;
      return;
    }
    agendar("antropometria", () => void salvarTesteAgora("antropometria", antropo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textos.antropometria, confirmados.antropometria]);
  const primeiraDobra = useRef(true);
  useEffect(() => {
    if (primeiraDobra.current) {
      primeiraDobra.current = false;
      return;
    }
    agendar("dobras", () => void salvarTesteAgora("dobras_cutaneas", dobrasT));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textos.dobras_cutaneas, confirmados.dobras_cutaneas]);
  const primeiraBia = useRef(true);
  useEffect(() => {
    if (primeiraBia.current) {
      primeiraBia.current = false;
      return;
    }
    agendar("bia", () => void salvarTesteAgora("bioimpedancia", bia));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textos.bioimpedancia, confirmados.bioimpedancia]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void sincronizar();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    // Recupera o que ficou guardado no aparelho (ex.: a página fechou sem internet).
    void contarFila().then((itens) => {
      const recuperados: Record<string, Textos> = {};
      for (const i of itens) if (i.tipo === "salvarTeste") recuperados[String(i.args[1])] = textosDe(i.args[2] as Resposta[]);
      if (Object.keys(recuperados).length) {
        setTextos((m) => ({ ...m, ...recuperados }));
        setSalvamento({ estado: "offline", texto: "Recuperamos dados digitados sem internet neste aparelho." });
      }
      if (itens.length && navigator.onLine) void sincronizar();
    });
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- progresso ---------------- */
  const escolhido = props.protocolos.find((p) => p.codigo === protocolo);
  const variante = escolhido?.variantes.find((v) => v.sexo === sexo && (v.idadeMin ?? 0) <= idade && idade <= (v.idadeMax ?? 200))
    ?? escolhido?.variantes.find((v) => v.sexo === sexo);
  const dobrasExigidas = (variante?.dobrasSomadas ?? []) as string[];
  const fotosPorVista = Object.fromEntries(
    VISTAS_FOTO.map((v) => [v.codigo, (a.fotos ?? []).filter((f) => f.vista === v.codigo).length + fotosPendentes.filter((f) => f.vista === v.codigo).length]),
  );
  const progresso = progressoEtapas({
    realizadaEm,
    sexo,
    antropometria: valores.antropometria,
    camposAntropometria: antropo?.campos ?? [],
    protocolos: protocolo ? [protocolo] : [],
    dobrasExigidas,
    dobrasMedidas: valores.dobras,
    biaPercentual: valores.bia.bia_percentual_gordura ?? null,
    fotosPorVista,
    consentimentoFotos: a.consentimento_fotos,
  });

  function irPara(n: NumeroEtapa) {
    // Grava na hora o que estava aguardando o autosave.
    for (const [nome, t] of Object.entries(temporizadores.current)) {
      clearTimeout(t);
      delete temporizadores.current[nome];
      if (nome === "antropometria") void salvarTesteAgora("antropometria", antropo);
      if (nome === "dobras") void salvarTesteAgora("dobras_cutaneas", dobrasT);
      if (nome === "bia") void salvarTesteAgora("bioimpedancia", bia);
      if (nome === "observacoes") void executar("salvarObservacoes", [a.id, observacoes]);
    }
    setEtapa(n);
    setErro(null);
    window.history.replaceState(null, "", `?etapa=${n}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- composição (cálculo no aparelho) ---------------- */
  const calculo = useMemo(() => {
    const entrada = entradaComposicao({ sexo, idade, antropometria: valores.antropometria, dobras: valores.dobras });
    if (!entrada || !escolhido) return null;
    return calcularComposicaoVarios([escolhido], entrada, conversao, null);
  }, [sexo, idade, valores, escolhido, conversao]);

  const nomesProtocolo = Object.fromEntries(props.protocolos.map((p) => [p.codigo, p.nome]));
  const indicadores = indicadoresComposicao({
    antropometria: valores.antropometria,
    resultados: (calculo?.resultados ?? []).map((r) => ({ codigo: r.codigo, valor: r.valor, unidade: r.unidade, protocolo_codigo: r.protocolo ?? "", protocolo_versao: r.protocolo_versao })),
    nomesProtocolo,
    bioimpedancia: valores.bia,
  });

  const pendenciasTexto = (codigo: string, t: TesteBanco | undefined) =>
    t ? respostasDe(t.campos, textos[codigo] ?? {}, confirmados[codigo] ?? new Set()).pendentes : [];

  const campoProps = (codigo: string, t: TesteBanco | undefined) => ({
    textos: textos[codigo] ?? {},
    confirmados: confirmados[codigo] ?? new Set<string>(),
    onTexto: (k: string, v: string) => alterarTexto(codigo, t, k, v),
    onConfirmar: (k: string, ok: boolean) => alterarConfirmado(codigo, k, ok),
  });

  /* ---------------- render ---------------- */
  return (
    <>
      <header className="assistente-topo">
        <div>
          <span className="rotulo suave">Avaliação física</span>
          <h1 style={{ margin: "2px 0" }}>{props.identificacao?.aluno_nome ?? a.aluno_nome}</h1>
          <p className="suave pequeno" style={{ margin: 0 }}>
            {dataHoraBR(deDataHoraLocal(realizadaEm))} · {props.identificacao?.profissional_nome ?? ""}
            {props.identificacao?.profissional_cref ? ` · ${textoRegistro(props.identificacao.profissional_cref)}` : ""}
            {a.versao > 1 ? ` · versão ${a.versao}` : ""}
          </p>
        </div>
        <p className={`estado-salvamento ${salvamento.estado}`} role="status" aria-live="polite">
          {!online
            ? `Sem conexão · ${naFila} alteração(ões) no aparelho`
            : salvamento.estado === "salvando"
              ? "Salvando…"
              : salvamento.texto ?? (editavel ? "Salvamento automático ligado" : "Avaliação assinada: somente leitura")}
          {online && naFila > 0 && (
            <button type="button" className="secundario" onClick={() => void sincronizar()}>
              Enviar agora
            </button>
          )}
        </p>
      </header>

      <nav className="passos-avaliacao" aria-label="Etapas da avaliação">
        <ol>
          {ETAPAS.map((e) => {
            const s = e.numero === 7 ? (a.status === "rascunho" ? "vazia" : "completa") : progresso[e.numero].status;
            return (
              <li key={e.numero}>
                <button
                  type="button"
                  className={`etapa ${s} ${etapa === e.numero ? "atual" : ""}`}
                  aria-current={etapa === e.numero ? "step" : undefined}
                  onClick={() => irPara(e.numero)}
                >
                  <span className="etapa-icone" aria-hidden>
                    {ICONE[s]}
                  </span>
                  <span className="etapa-numero">{e.numero}</span>
                  <span className="etapa-nome">{e.nome}</span>
                  <span className="sr">{s === "completa" ? "completa" : s === "parcial" ? "em andamento" : "não iniciada"}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {!editavel && (
        <p className="aviso">
          Esta avaliação está {a.status === "assinada" ? "assinada" : "substituída por uma correção"}. Para mudar algo, abra a sessão e crie uma correção.
        </p>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}

      <fieldset disabled={!editavel || pendente} className="sem-borda">
        {etapa === 1 && (
          <section className="cartao pilha">
            <h2>1. Dados básicos</h2>
            <div className="grade-campos">
              <Fixo rotulo="Nome completo" valor={props.identificacao?.aluno_nome ?? a.aluno_nome} />
              <Fixo
                rotulo="Data de nascimento"
                valor={nascimento ? new Date(`${nascimento}T12:00:00`).toLocaleDateString("pt-BR") : "não informada no cadastro"}
              />
              <Fixo rotulo="Idade na data da avaliação" valor={`${idade} anos`} ajuda="Calculada automaticamente." />
              <label>
                Data e hora da avaliação
                <input
                  type="datetime-local"
                  className="campo-grande"
                  value={realizadaEm}
                  max={paraDataHoraLocal(new Date().toISOString())}
                  onChange={(e) => {
                    setRealizadaEm(e.target.value);
                    if (e.target.value) agendar("basicos", () => void executar("salvarDadosBasicos", [a.id, deDataHoraLocal(e.target.value), sexo]), 600);
                  }}
                />
              </label>
              <label>
                Sexo usado pelo protocolo
                <select
                  className="campo-grande"
                  value={sexo}
                  onChange={(e) => {
                    const s = e.target.value as Sexo;
                    setSexo(s);
                    void executar("salvarDadosBasicos", [a.id, deDataHoraLocal(realizadaEm), s]);
                  }}
                >
                  <option value="feminino">Feminino</option>
                  <option value="masculino">Masculino</option>
                </select>
                <span className="suave pequeno">As equações foram publicadas por sexo biológico. Vem do cadastro; ajuste se necessário.</span>
              </label>
            </div>
            {antropo ? (
              <div className="grade-campos">
                {antropo.campos
                  .filter((c) => c.codigo === "estatura" || c.codigo === "massa")
                  .sort((x) => (x.codigo === "estatura" ? -1 : 1))
                  .map((c) => (
                    <CampoMedida key={c.codigo} campo={{ ...c, rotulo: c.codigo === "estatura" ? "Altura" : "Peso corporal" }} lado="" {...campoProps("antropometria", antropo)} />
                  ))}
              </div>
            ) : (
              <SemTeste nome="Antropometria" />
            )}
            {props.anterior && !a.respostas.some((r) => r.teste_codigo === "antropometria") && valores.antropometria.estatura != null && (
              <p className="suave pequeno">Altura trazida da avaliação de {dataHoraBR(props.anterior.realizada_em)}. Confira.</p>
            )}
            <Pendencias itens={pendenciasTexto("antropometria", antropo)} />
          </section>
        )}

        {etapa === 2 && (
          <section className="pilha">
            <div className="cartao">
              <h2>2. Protocolo</h2>
              <p className="suave">
                Escolha o protocolo de dobras cutâneas desta avaliação, de acordo com o perfil do aluno e a sua formação. As próximas etapas
                pedem só os pontos de medida e os dados que o protocolo escolhido exige.
              </p>
              {props.catalogoDobras.length === 0 && <p className="aviso">Nenhum protocolo de dobras cadastrado.</p>}
              <fieldset className="sem-borda">
                <legend>Protocolo de dobras cutâneas</legend>
                <div className="opcoes-protocolo">
                  {props.catalogoDobras.map((c) => {
                    const p = props.protocolos.find((x) => x.codigo === c.codigo);
                    const temSexo = p ? p.variantes.some((v) => v.sexo === sexo) : false;
                    const motivo = !p ? "aguardando aprovação do responsável técnico" : !temSexo ? `sem equação para o sexo ${sexo}` : null;
                    return (
                      <label key={c.codigo} className={`opcao ${protocolo === c.codigo ? "marcada" : ""} ${motivo ? "indisponivel" : ""}`}>
                        <input
                          type="radio"
                          name="protocolo"
                          value={c.codigo}
                          disabled={!!motivo}
                          checked={protocolo === c.codigo}
                          onChange={() => {
                            setProtocolo(c.codigo);
                            iniciar(async () => {
                              const r = await executar("salvarConfigComposicao", [a.id, [c.codigo], conversao, a.meta_percentual_gordura]);
                              if (!r.erro) await salvarTesteAgora("dobras_cutaneas", dobrasT);
                            });
                          }}
                        />
                        <span>
                          <strong>{c.nome}</strong>
                          <span className="suave pequeno" style={{ display: "block" }}>
                            {c.populacao}
                            {motivo && ` · ${motivo}`}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              {escolhido?.saida === "densidade" && (
                <label style={{ maxWidth: 320 }}>
                  Conversão da densidade em % de gordura
                  <select
                    className="campo-grande"
                    value={conversao}
                    onChange={(e) => {
                      const c = e.target.value as Conversao;
                      setConversao(c);
                      iniciar(async () => {
                        const r = await executar("salvarConfigComposicao", [a.id, [protocolo], c, a.meta_percentual_gordura]);
                        if (!r.erro) await salvarTesteAgora("dobras_cutaneas", dobrasT);
                      });
                    }}
                  >
                    <option value="siri">Siri (1961)</option>
                    <option value="brozek">Brozek (1963)</option>
                  </select>
                </label>
              )}
            </div>
            {escolhido && variante && (
              <div className="cartao">
                <h3>O que será medido no {escolhido.nome}</h3>
                <ol className="pequeno">
                  {dobrasExigidas.map((d) => (
                    <li key={d}>{DOBRAS[d as Dobra] ?? d}</li>
                  ))}
                </ol>
                {variante.outrasMedidas.length > 0 && (
                  <p className="suave pequeno">Também usa: {variante.outrasMedidas.map((m) => nomeMedida(m)).join(", ")}.</p>
                )}
                {variante.aviso && <p className="aviso">{variante.aviso}</p>}
                <p className="suave pequeno">
                  {escolhido.populacao} · versão {escolhido.versao} · {escolhido.referencia}
                </p>
                <button type="button" onClick={() => irPara(3)}>
                  Seguir para as dobras →
                </button>
              </div>
            )}
          </section>
        )}

        {etapa === 3 && (
          <section className="pilha">
            <div className="cartao">
              <h2>3. Dobras cutâneas{escolhido ? ` · ${escolhido.nome}` : ""}</h2>
              {!escolhido ? (
                <>
                  <p className="aviso">Escolha o protocolo na etapa 2 para ver os pontos de medida.</p>
                  <button type="button" onClick={() => irPara(2)}>
                    Escolher o protocolo
                  </button>
                </>
              ) : (
                <p className="suave">
                  Pontos do protocolo escolhido.{" "}
                  <button type="button" className="secundario" onClick={() => irPara(2)}>
                    Trocar protocolo
                  </button>
                </p>
              )}
            </div>

            {escolhido && variante && dobrasT && (
              <div className="cartao">
                <h3>Pontos de medição ({dobrasExigidas.length})</h3>
                <p className="suave">
                  Lado direito, em milímetros. Três medidas por ponto: o app usa a mediana e avisa quando a diferença passa de 2 mm.
                </p>
                <ol className="pontos-dobras">
                  {dobrasExigidas.map((d) => {
                    const c = dobrasT.campos.find((x) => x.codigo === d);
                    const ponto = PONTOS_ANATOMICOS[d as Dobra];
                    if (!c) return null;
                    return (
                      <li key={d} className="ponto-dobra">
                        <div>
                          <strong>{DOBRAS[d as Dobra] ?? c.rotulo}</strong> <span className="etiqueta">{ponto?.direcao}</span>
                          <p className="suave pequeno">{ponto?.local}</p>
                        </div>
                        <Tentativas campo={c} {...campoProps("dobras_cutaneas", dobrasT)} />
                      </li>
                    );
                  })}
                </ol>
                <p className="suave pequeno">
                  Dados adicionais pedidos pela equação:{" "}
                  {variante.outrasMedidas.length === 0
                    ? "nenhum."
                    : variante.outrasMedidas
                        .map((m) => {
                          const v = m === "idade" ? idade : valores.antropometria[m];
                          return `${nomeMedida(m)} ${v == null ? "(falta, preencha na etapa 1 ou 4)" : `(${num(v, m === "idade" ? 0 : 1)})`}`;
                        })
                        .join(", ")}
                </p>
                <Pendencias itens={pendenciasTexto("dobras_cutaneas", dobrasT)} />
              </div>
            )}

            {escolhido && (
              <div className="cartao">
                <h3>Resultado</h3>
                {!calculo && <p className="aviso">Informe peso e altura na etapa 1 para calcular.</p>}
                {calculo?.linhas.map((l) =>
                  l.erro ? (
                    <p key={l.protocolo} className="aviso" role="alert">
                      Ainda não dá para calcular. {l.erro}
                    </p>
                  ) : (
                    <div key={l.protocolo}>
                      <div className="trio">
                        <Numero rotulo="% de gordura" valor={`${num(l.percentualGordura)}%`} />
                        <Numero rotulo="Massa de gordura" valor={`${num(l.massaGordaKg)} kg`} />
                        <Numero rotulo="Massa livre de gordura" valor={`${num(l.massaMagraKg)} kg`} />
                      </div>
                      <p className="suave pequeno">
                        {escolhido.nome} (versão {escolhido.versao}) · soma das dobras {num(l.soma ?? null)} mm
                        {l.densidade != null && ` · densidade ${num(l.densidade, 4)} g/ml, convertida por ${conversao === "brozek" ? "Brozek" : "Siri"}`}
                        <br />
                        Equação: <code>{variante?.expressao}</code> · {escolhido.referencia}
                      </p>
                      {l.avisos.map((x) => (
                        <p key={x} className="aviso">
                          {x}
                        </p>
                      ))}
                      <p className="suave pequeno">Estimativa por equação, não uma medida direta.</p>
                    </div>
                  ),
                )}
              </div>
            )}
          </section>
        )}

        {etapa === 4 && (
          <section className="pilha">
            <div className="cartao">
              <h2>4. Medidas corporais</h2>
              <p className="suave">
                Circunferências em centímetros, com fita métrica sem comprimir a pele. Deixe em branco o que não for medido. Os valores são
                salvos sozinhos e podem ser editados até a finalização.
              </p>
            </div>
            {!antropo && <SemTeste nome="Antropometria" />}
            {antropo &&
              GRUPOS_PERIMETROS.map((g, i) => (
                <div key={g.codigo} className="cartao">
                  <h3>
                    {String.fromCharCode(65 + i)}. {g.nome}
                  </h3>
                  <div className="grade-campos">
                    {g.campos.map((codigo) => {
                      const c = antropo.campos.find((x) => x.codigo === codigo);
                      if (!c) return null;
                      const rotulo = ROTULO_PERIMETRO[codigo] ?? c.rotulo;
                      return c.lados ? (
                        <div key={codigo} className="par-lados">
                          <CampoMedida campo={{ ...c, rotulo: `${rotulo} direito` }} lado="D" {...campoProps("antropometria", antropo)} />
                          <CampoMedida campo={{ ...c, rotulo: `${rotulo} esquerdo` }} lado="E" {...campoProps("antropometria", antropo)} />
                        </div>
                      ) : (
                        <CampoMedida key={codigo} campo={{ ...c, rotulo }} lado="" {...campoProps("antropometria", antropo)} />
                      );
                    })}
                  </div>
                </div>
              ))}
            <Pendencias itens={pendenciasTexto("antropometria", antropo)} />
          </section>
        )}

        {etapa === 5 && (
          <section className="pilha">
            <div className="cartao">
              <h2>5. Composição corporal</h2>
              <p className="suave">
                Calculada a partir do peso, da altura e das circunferências. O % de gordura vem das dobras cutâneas (etapa 3) ou da
                bioimpedância, se houver aparelho.
              </p>
              <TabelaIndicadores indicadores={indicadores} />
              <p className="suave pequeno">
                Massa livre de gordura inclui músculos, ossos, órgãos e água: não é a mesma coisa que massa muscular. Massa muscular só aparece
                quando medida por um método próprio (aqui, o valor do aparelho de bioimpedância).
              </p>
            </div>
            {bia ? (
              <div className="cartao">
                <h3>Bioimpedância (opcional)</h3>
                <p className="suave">Digite os valores mostrados pelo aparelho. Eles ficam separados das dobras e nunca são misturados.</p>
                <div className="grade-campos">
                  {bia.campos.map((c) => (
                    <CampoMedida key={c.codigo} campo={c} lado="" {...campoProps("bioimpedancia", bia)} />
                  ))}
                </div>
                <Pendencias itens={pendenciasTexto("bioimpedancia", bia)} />
              </div>
            ) : (
              <p className="suave">A bioimpedância ainda não foi aprovada pelo responsável técnico.</p>
            )}
          </section>
        )}

        {etapa === 6 && (
          <section className="pilha">
            <div className="cartao">
              <h2>6. Registros fotográficos</h2>
              <p className="suave">Frontal, lateral e posterior. Use a câmera do aparelho ou escolha da galeria.</p>
              <ul className="pequeno">
                {ORIENTACOES_FOTO.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
              <p className="suave pequeno">
                Fotos são dados pessoais sensíveis: ficam em pasta privada, só o profissional responsável e o aluno veem, e só com a
                autorização de fotos do aluno.
              </p>
              {props.anterior && props.anterior.fotos.length > 0 && (
                <FotosReferencia fotos={props.anterior.fotos} data={props.anterior.realizada_em} />
              )}
            </div>
            <BlocoPostural
              alunoId={a.aluno_id}
              postural={a.postural ?? {}}
              fotos={a.fotos ?? []}
              fotosPendentes={fotosPendentes}
              consentimentoFotos={a.consentimento_fotos}
              editavel={editavel}
              onSalvar={(p: Postural) => void executar("salvarPostural", [a.id, p])}
              onEnviarFoto={(vista: Vista, arquivo: File) => {
                const ext = (arquivo.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
                iniciar(async () => {
                  const r = await executar("enviarFoto", [a.id, a.aluno_id, vista, arquivo, ext]);
                  if (!r.erro && !r.offline) router.refresh();
                });
              }}
              onRemoverFoto={(id) => {
                if (!window.confirm("Remover esta foto?")) return;
                iniciar(async () => {
                  const r = await removerFoto(a.id, id);
                  if (r.erro) setErro(r.erro);
                  else router.refresh();
                });
              }}
            />
          </section>
        )}

        {etapa === 7 && (
          <section className="pilha">
            <div className="cartao">
              <h2>7. Revisão e finalização</h2>
              <p className="suave">Confira os dados. Toque em uma etapa para corrigir.</p>
              {([1, 2, 3, 4, 5, 6] as const).map((n) => (
                <div key={n} className="revisao-etapa">
                  <div className="linha" style={{ justifyContent: "space-between" }}>
                    <strong>
                      {ICONE[progresso[n].status]} {n}. {ETAPAS[n - 1]!.nome}
                    </strong>
                    <button type="button" className="secundario" onClick={() => irPara(n)}>
                      {editavel ? "Editar" : "Ver"}
                    </button>
                  </div>
                  {progresso[n].faltando.length > 0 && (
                    <p className="suave pequeno">Não preenchido: {progresso[n].faltando.slice(0, 8).join(", ")}{progresso[n].faltando.length > 8 ? "…" : ""}</p>
                  )}
                </div>
              ))}
            </div>
            <div className="cartao">
              <h3>Resumo</h3>
              <ResumoMedidas antropo={antropo} valores={valores.antropometria} />
              <TabelaIndicadores indicadores={indicadores} />
            </div>
            <div className="cartao">
              <label>
                Observações do profissional (saem no relatório)
                <textarea
                  rows={4}
                  value={observacoes}
                  onChange={(e) => {
                    setObservacoes(e.target.value);
                    const v = e.target.value;
                    agendar("observacoes", () => void executar("salvarObservacoes", [a.id, v]));
                  }}
                />
              </label>
            </div>
            {editavel ? (
              <div className="cartao">
                <p>Ao finalizar, a avaliação é assinada com seu nome, registro profissional, data e hora e fica travada. Correções depois criam uma nova versão.</p>
                {(naFila > 0 || !online) && <p className="aviso">Finalizar precisa de internet e de todas as alterações já enviadas.</p>}
                <label className="check">
                  <input type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} />
                  <span>Conferi os dados com o aluno.</span>
                </label>
                <button
                  type="button"
                  className="botao-grande"
                  disabled={!conferido || pendente || naFila > 0 || !online || salvamento.estado === "salvando"}
                  onClick={() => {
                    if (!window.confirm("Finalizar e assinar a avaliação? Depois disso ela não pode mais ser editada.")) return;
                    iniciar(async () => {
                      const obs = await salvarObservacoes(a.id, observacoes);
                      if (obs.erro) return setErro(obs.erro);
                      const r = await assinar(a.id);
                      if (r.erro) setErro(r.erro);
                      else router.refresh();
                    });
                  }}
                >
                  Finalizar e assinar
                </button>
              </div>
            ) : (
              <div className="cartao linha">
                <a className="botao" href={`/app/avaliacoes/${a.id}`}>
                  Ver relatório e PDF
                </a>
                <a className="botao secundario" href={`/pro/alunos/${a.aluno_id}/comparar`}>
                  Comparar com outras avaliações
                </a>
              </div>
            )}
          </section>
        )}
      </fieldset>

      <nav className="navegacao-etapas" aria-label="Navegação entre etapas">
        <button type="button" className="secundario" disabled={etapa === 1} onClick={() => irPara((etapa - 1) as NumeroEtapa)}>
          ← Anterior
        </button>
        <a className="botao secundario" href={`/pro/alunos/${a.aluno_id}`} onClick={() => irPara(etapa)}>
          Salvar e sair
        </a>
        <button type="button" disabled={etapa === 7} onClick={() => irPara((etapa + 1) as NumeroEtapa)}>
          Próxima →
        </button>
      </nav>
    </>
  );
}

/* ------------------------------------------------------------------ */

function Fixo({ rotulo, valor, ajuda }: { rotulo: string; valor: string; ajuda?: string }) {
  return (
    <div className="campo-fixo">
      <span className="rotulo suave">{rotulo}</span>
      <strong>{valor}</strong>
      {ajuda && <span className="suave pequeno">{ajuda}</span>}
    </div>
  );
}

function SemTeste({ nome }: { nome: string }) {
  return <p className="aviso">O teste {nome} ainda não foi aprovado pelo responsável técnico; peça a aprovação em Protocolos.</p>;
}

function Pendencias({ itens }: { itens: string[] }) {
  if (itens.length === 0) return null;
  return (
    <div className="aviso" role="alert">
      <strong>Não salvos até corrigir:</strong>
      <ul>
        {itens.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="cartao indicador">
      <span className="rotulo suave">{rotulo}</span>
      <span className="numero-grande">{valor}</span>
    </div>
  );
}

interface PropsCampo {
  textos: Textos;
  confirmados: Set<string>;
  onTexto: (k: string, v: string) => void;
  onConfirmar: (k: string, ok: boolean) => void;
}

/** Campo numérico grande, com unidade e confirmação quando fora da faixa esperada. */
function CampoMedida({ campo: c, lado, textos, confirmados, onTexto, onConfirmar }: PropsCampo & { campo: CampoTeste; lado: "" | "D" | "E" }) {
  const k = chave(c.codigo, lado, 1);
  const txt = textos[k] ?? "";
  const v = paraNumero(txt);
  const invalido = txt.trim() !== "" && !Number.isFinite(v);
  const fora = txt.trim() !== "" && Number.isFinite(v) && (v < c.faixa.min || v > c.faixa.max);
  const id = `campo-${k}`;
  return (
    <div className={`campo-medida ${lado ? `lado-${lado}` : ""}`}>
      <label htmlFor={id}>
        {c.rotulo}
        {c.opcional && <span className="suave"> (opcional)</span>}
      </label>
      <div className="com-unidade">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className="campo-grande"
          value={txt}
          aria-invalid={invalido || (fora && !confirmados.has(k))}
          onChange={(e) => onTexto(k, e.target.value)}
        />
        <span className="unidade">{c.unidade}</span>
      </div>
      {invalido && <span className="erro pequeno">Digite só números (use vírgula para decimais).</span>}
      {fora && (
        <label className="check aviso pequeno">
          <input type="checkbox" checked={confirmados.has(k)} onChange={(e) => onConfirmar(k, e.target.checked)} />
          <span>
            Fora do esperado ({c.faixa.min} a {c.faixa.max} {c.unidade}). Confirmo o valor.
          </span>
        </label>
      )}
    </div>
  );
}

/** Três medidas de uma dobra e a mediana. */
function Tentativas({ campo: c, textos, confirmados, onTexto, onConfirmar }: PropsCampo & { campo: CampoTeste }) {
  const ks = Array.from({ length: c.tentativas }, (_, i) => chave(c.codigo, "", i + 1));
  const valores = ks.map((k) => paraNumero(textos[k] ?? "")).filter((v) => Number.isFinite(v) && v > 0);
  const d = valores.length ? consolidarDobra(valores) : null;
  return (
    <div>
      <div className="linha">
        {ks.map((k, i) => {
          const v = paraNumero(textos[k] ?? "");
          const fora = (textos[k] ?? "").trim() !== "" && Number.isFinite(v) && (v < c.faixa.min || v > c.faixa.max);
          return (
            <span key={k} className="tentativa">
              <input
                inputMode="decimal"
                autoComplete="off"
                className="campo-grande"
                aria-label={`${c.rotulo}, medida ${i + 1}, em mm`}
                placeholder={`${i + 1}ª`}
                value={textos[k] ?? ""}
                onChange={(e) => onTexto(k, e.target.value)}
              />
              {fora && (
                <label className="check aviso pequeno">
                  <input type="checkbox" checked={confirmados.has(k)} onChange={(e) => onConfirmar(k, e.target.checked)} />
                  <span>Confirmo</span>
                </label>
              )}
            </span>
          );
        })}
        <span className="unidade">mm</span>
      </div>
      {d && (
        <p className={d.alerta ? "aviso pequeno" : "suave pequeno"}>
          Mediana {num(d.valor)} mm{d.alerta ? ` · diferença de ${num(d.amplitude)} mm entre as medidas: meça de novo` : ""}
        </p>
      )}
    </div>
  );
}

function TabelaIndicadores({ indicadores }: { indicadores: ReturnType<typeof indicadoresComposicao> }) {
  if (indicadores.length === 0) return <p className="suave">Sem dados suficientes para calcular ainda.</p>;
  return (
    <table className="tabela-indicadores">
      <thead>
        <tr>
          <th>Indicador</th>
          <th>Valor</th>
          <th>Origem</th>
        </tr>
      </thead>
      <tbody>
        {indicadores.map((i) => (
          <tr key={i.codigo}>
            <td>{i.rotulo}</td>
            <td>
              <strong>
                {num(i.valor, i.unidade === "" ? 2 : 1)}
                {i.unidade === "%" ? "%" : i.unidade ? ` ${i.unidade}` : ""}
              </strong>
            </td>
            <td className="suave pequeno">
              {NOME_ORIGEM[i.origem]} · {i.fonte}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResumoMedidas({ antropo, valores }: { antropo?: TesteBanco; valores: Record<string, number> }) {
  if (!antropo) return null;
  const linhas: { rotulo: string; valor: string }[] = [];
  for (const c of antropo.campos) {
    for (const lado of c.lados ? ["D", "E"] : [""]) {
      const v = valores[lado ? `${c.codigo}_${lado}` : c.codigo];
      if (v == null) continue;
      const nome = (ROTULO_PERIMETRO[c.codigo] ?? c.rotulo).replace(" (opcional)", "");
      linhas.push({ rotulo: `${nome}${lado === "D" ? " direito" : lado === "E" ? " esquerdo" : ""}`, valor: `${num(v)} ${c.unidade}` });
    }
  }
  if (linhas.length === 0) return <p className="suave">Nenhuma medida registrada.</p>;
  return (
    <dl className="lista-medidas">
      {linhas.map((l) => (
        <div key={l.rotulo}>
          <dt className="suave">{l.rotulo}</dt>
          <dd>{l.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Fotos da última avaliação para repetir o enquadramento. */
function FotosReferencia({ fotos, data }: { fotos: FotoAvaliacao[]; data: string }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const daVista = VISTAS_FOTO.map((v) => ({ ...v, foto: fotos.filter((f) => f.vista === v.codigo).at(-1) })).filter((v) => v.foto);
  useEffect(() => {
    if (!daVista.length || !navigator.onLine) return;
    void supabaseNavegador()
      .storage.from("saude")
      .createSignedUrls(daVista.map((v) => v.foto!.path), 600)
      .then(({ data: d }) => setUrls(Object.fromEntries((d ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl as string]))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fotos]);
  if (!daVista.length) return null;
  return (
    <details>
      <summary>Referência: fotos da avaliação de {dataHoraBR(data)}</summary>
      <div className="fotos-lado-a-lado">
        {daVista.map((v) => (
          <figure key={v.codigo}>
            {urls[v.foto!.path] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[v.foto!.path]} alt={`Foto ${v.nome} anterior`} />
            ) : (
              <div className="foto-vazia suave">carregando…</div>
            )}
            <figcaption className="suave pequeno">{v.nome}</figcaption>
          </figure>
        ))}
      </div>
    </details>
  );
}
