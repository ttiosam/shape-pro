/**
 * Módulo "Avaliação Física": organização em 7 etapas, indicadores de
 * composição corporal e comparação entre duas avaliações.
 * Funções puras, usadas no navegador (assistente) e no servidor (comparação e PDF).
 *
 * Regras:
 *  - massa livre de gordura não é massa muscular; massa muscular só aparece
 *    quando informada por um método que a mede ou estima (bioimpedância), com a origem;
 *  - estimativas por equação são marcadas como estimativas;
 *  - a comparação mostra aumento, redução ou estabilidade, sem dizer se é
 *    melhora: isso depende do objetivo do aluno.
 */
import type { CampoTeste, Sexo } from "@shape/protocolos";
import { consolidarRespostas, respostasDoTeste, type Resposta } from "./avaliacao";

export const ETAPAS = [
  { numero: 1, nome: "Dados básicos" },
  { numero: 2, nome: "Protocolo" },
  { numero: 3, nome: "Dobras cutâneas" },
  { numero: 4, nome: "Medidas corporais" },
  { numero: 5, nome: "Composição corporal" },
  { numero: 6, nome: "Registros fotográficos" },
  { numero: 7, nome: "Revisão e finalização" },
] as const;

/** Protocolos de dobras oferecidos primeiro na etapa 2, nesta ordem (pedido de Sam). */
export const PROTOCOLOS_DOBRAS_PRINCIPAIS = ["jp7", "jp3", "faulkner4", "petroski4", "yuhasz6"] as const;

/** Ordena o catálogo de dobras: os principais na ordem acima, depois os demais por nome. */
export function ordenarProtocolosDobras<T extends { codigo: string; nome: string }>(lista: T[]): T[] {
  const pos = (c: string) => {
    const i = (PROTOCOLOS_DOBRAS_PRINCIPAIS as readonly string[]).indexOf(c);
    return i === -1 ? PROTOCOLOS_DOBRAS_PRINCIPAIS.length : i;
  };
  return [...lista].sort((a, b) => pos(a.codigo) - pos(b.codigo) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export type NumeroEtapa = (typeof ETAPAS)[number]["numero"];

/** Perímetros agrupados como no formulário (campos do teste "antropometria"). */
export const GRUPOS_PERIMETROS: readonly { codigo: string; nome: string; campos: string[] }[] = [
  {
    codigo: "tronco",
    nome: "Tronco",
    campos: ["perimetro_pescoco", "perimetro_torax", "perimetro_cintura", "perimetro_abdomen", "perimetro_quadril", "perimetro_ombros"],
  },
  {
    codigo: "superiores",
    nome: "Membros superiores",
    campos: ["perimetro_braco_relaxado", "perimetro_braco_contraido", "perimetro_antebraco"],
  },
  {
    codigo: "inferiores",
    nome: "Membros inferiores",
    campos: ["perimetro_coxa_medial", "perimetro_coxa_proximal", "perimetro_panturrilha"],
  },
];

/** Campos que, se não medidos, não contam como pendência (medidas extras). */
export const PERIMETROS_OPCIONAIS = new Set(["perimetro_ombros", "perimetro_coxa_proximal"]);

/** Rótulos dos perímetros no assistente (mais claros que os do catálogo). */
export const ROTULO_PERIMETRO: Record<string, string> = {
  perimetro_pescoco: "Pescoço",
  perimetro_torax: "Tórax / peitoral",
  perimetro_cintura: "Cintura",
  perimetro_abdomen: "Abdômen",
  perimetro_quadril: "Quadril",
  perimetro_ombros: "Ombros (opcional)",
  perimetro_braco_relaxado: "Braço relaxado",
  perimetro_braco_contraido: "Braço contraído",
  perimetro_antebraco: "Antebraço",
  perimetro_coxa_medial: "Coxa (ponto médio)",
  perimetro_coxa_proximal: "Coxa proximal (opcional)",
  perimetro_panturrilha: "Panturrilha",
};

/** Vistas pedidas no registro fotográfico (as do banco; lateral esquerda é opcional). */
export const VISTAS_FOTO: readonly { codigo: string; nome: string }[] = [
  { codigo: "anterior", nome: "Frontal" },
  { codigo: "lateral_direita", nome: "Lateral" },
  { codigo: "posterior", nome: "Posterior" },
];

export const ORIENTACOES_FOTO = [
  "Mesmo local, fundo liso e a mesma luz das avaliações anteriores.",
  "Câmera parada na altura do umbigo, a cerca de 2,5 m, sem zoom e na vertical.",
  "Aluno descalço, com roupa justa ou de banho, pés afastados na largura do quadril e braços ao lado do corpo.",
  "Use a grade para alinhar o eixo do corpo no centro da foto.",
];

export type StatusEtapa = "vazia" | "parcial" | "completa";

export interface EstadoAvaliacao {
  realizadaEm: string | null;
  sexo: Sexo | null;
  /** Valores consolidados do teste "antropometria" (massa, estatura, perimetro_x, perimetro_x_D/E). */
  antropometria: Record<string, number>;
  camposAntropometria: readonly CampoTeste[];
  protocolos: string[];
  /** Dobras exigidas pelo protocolo escolhido e as já medidas. */
  dobrasExigidas: string[];
  dobrasMedidas: Record<string, number>;
  biaPercentual: number | null;
  fotosPorVista: Record<string, number>;
  consentimentoFotos: boolean;
}

/** Situação de cada etapa e o que falta, para os indicadores de preenchimento. */
export function progressoEtapas(e: EstadoAvaliacao): Record<NumeroEtapa, { status: StatusEtapa; faltando: string[] }> {
  const st = (feitos: number, total: number): StatusEtapa => (feitos === 0 ? "vazia" : feitos >= total ? "completa" : "parcial");

  const basicos: string[] = [];
  if (!e.realizadaEm) basicos.push("data da avaliação");
  if (!e.sexo) basicos.push("sexo do protocolo");
  if (e.antropometria.estatura == null) basicos.push("altura");
  if (e.antropometria.massa == null) basicos.push("peso");

  const perimetros: string[] = [];
  let totalPer = 0;
  for (const g of GRUPOS_PERIMETROS) {
    for (const codigo of g.campos) {
      if (PERIMETROS_OPCIONAIS.has(codigo)) continue;
      const campo = e.camposAntropometria.find((c) => c.codigo === codigo);
      if (!campo) continue;
      for (const lado of campo.lados ? ["D", "E"] : [""]) {
        totalPer += 1;
        const k = lado ? `${codigo}_${lado}` : codigo;
        if (e.antropometria[k] == null) {
          perimetros.push(`${ROTULO_PERIMETRO[codigo] ?? campo.rotulo}${lado === "D" ? " direito" : lado === "E" ? " esquerdo" : ""}`);
        }
      }
    }
  }

  const temComposicao = e.biaPercentual != null || (e.protocolos.length > 0 && e.dobrasExigidas.every((d) => e.dobrasMedidas[d] != null));
  const composicao: string[] = [];
  if (e.antropometria.massa == null || e.antropometria.estatura == null) composicao.push("peso e altura (etapa 1)");
  if (e.antropometria.perimetro_cintura == null || e.antropometria.perimetro_quadril == null) composicao.push("cintura e quadril (etapa 4)");
  if (!temComposicao) composicao.push("% de gordura (dobras na etapa 3 ou bioimpedância)");

  const dobras: string[] = [];
  if (e.protocolos.length === 0) dobras.push("escolher o protocolo na etapa 2");
  for (const d of e.dobrasExigidas) if (e.dobrasMedidas[d] == null) dobras.push(d);

  const fotos = e.consentimentoFotos ? VISTAS_FOTO.filter((v) => !e.fotosPorVista[v.codigo]).map((v) => `foto ${v.nome.toLowerCase()}`) : [];

  const totalComp = 3;
  return {
    1: { status: st(4 - basicos.length, 4), faltando: basicos },
    2: { status: e.protocolos.length > 0 ? "completa" : "vazia", faltando: e.protocolos.length > 0 ? [] : ["escolher o protocolo"] },
    4: { status: st(totalPer - perimetros.length, totalPer), faltando: perimetros },
    5: { status: st(totalComp - composicao.length, totalComp), faltando: composicao },
    3: {
      status: e.protocolos.length === 0 ? "vazia" : st(e.dobrasExigidas.length - (dobras.length), e.dobrasExigidas.length || 1),
      faltando: dobras,
    },
    6: {
      status: !e.consentimentoFotos ? "vazia" : st(VISTAS_FOTO.length - fotos.length, VISTAS_FOTO.length),
      faltando: e.consentimentoFotos ? fotos : ["o aluno não autorizou fotos"],
    },
    7: { status: "vazia", faltando: [] },
  };
}

/* ------------------------------------------------------------------ */
/* Composição corporal                                                 */
/* ------------------------------------------------------------------ */

export type Origem = "calculado" | "estimado" | "informado";

export interface Indicador {
  codigo: string;
  rotulo: string;
  valor: number;
  unidade: string;
  origem: Origem;
  /** Como chegou ao valor: fórmula, protocolo ou aparelho. */
  fonte: string;
}

export interface ResultadoLido {
  codigo: string;
  valor: number | string;
  unidade: string;
  protocolo_codigo: string;
  protocolo_versao?: number | null;
  formula?: string | null;
}

/** IMC, RCQ e RCE calculados das medidas (unidades: kg, cm). */
export function indicadoresAntropometricos(antropo: Record<string, number>): Indicador[] {
  const out: Indicador[] = [];
  const { massa, estatura } = antropo;
  const cintura = antropo.perimetro_cintura;
  const quadril = antropo.perimetro_quadril;
  if (massa != null && estatura) {
    out.push({ codigo: "imc", rotulo: "IMC", valor: massa / (estatura / 100) ** 2, unidade: "kg/m²", origem: "calculado", fonte: "Peso (kg) ÷ altura² (m)" });
  }
  if (cintura != null && quadril) {
    out.push({ codigo: "rcq", rotulo: "Relação cintura-quadril", valor: cintura / quadril, unidade: "", origem: "calculado", fonte: "Cintura (cm) ÷ quadril (cm)" });
  }
  if (cintura != null && estatura) {
    out.push({ codigo: "rce", rotulo: "Relação cintura-estatura", valor: cintura / estatura, unidade: "", origem: "calculado", fonte: "Cintura (cm) ÷ altura (cm)" });
  }
  return out;
}

/** Massa de gordura e massa livre de gordura a partir do % de gordura. */
export function massasDoPercentual(massa: number, percentual: number) {
  const gordura = (massa * percentual) / 100;
  return { massaGordura: gordura, massaLivreGordura: massa - gordura };
}

/**
 * Indicadores de composição: os calculados das medidas, os estimados por
 * protocolo de dobras (gravados com a fórmula e a versão) e os informados pela
 * bioimpedância. Massa muscular só vem da bioimpedância.
 */
export function indicadoresComposicao(p: {
  antropometria: Record<string, number>;
  resultados: readonly ResultadoLido[];
  nomesProtocolo: Record<string, string>;
  bioimpedancia?: Record<string, number>;
  modeloBia?: string;
}): Indicador[] {
  const out = indicadoresAntropometricos(p.antropometria);
  const protocolos = [...new Set(p.resultados.filter((r) => r.protocolo_codigo).map((r) => r.protocolo_codigo))];
  for (const cod of protocolos) {
    const de = (c: string) => p.resultados.find((r) => r.protocolo_codigo === cod && r.codigo === c);
    const pg = de("percentual_gordura");
    if (!pg) continue;
    const nome = p.nomesProtocolo[cod] ?? cod;
    const versao = pg.protocolo_versao ? ` v${pg.protocolo_versao}` : "";
    const fonte = `${nome}${versao}`;
    out.push({ codigo: `percentual_gordura:${cod}`, rotulo: `% de gordura (${nome})`, valor: Number(pg.valor), unidade: "%", origem: "estimado", fonte });
    const mg = de("massa_gorda");
    const ml = de("massa_magra");
    if (mg) out.push({ codigo: `massa_gorda:${cod}`, rotulo: "Massa de gordura", valor: Number(mg.valor), unidade: "kg", origem: "estimado", fonte: `Peso × %G ÷ 100 (${fonte})` });
    if (ml) out.push({ codigo: `massa_magra:${cod}`, rotulo: "Massa livre de gordura", valor: Number(ml.valor), unidade: "kg", origem: "estimado", fonte: `Peso − massa de gordura (${fonte})` });
  }
  const bia = p.bioimpedancia ?? {};
  const aparelho = `Bioimpedância${p.modeloBia ? ` (${p.modeloBia})` : ""}, valor do aparelho`;
  if (bia.bia_percentual_gordura != null) {
    out.push({ codigo: "percentual_gordura:bia", rotulo: "% de gordura (bioimpedância)", valor: bia.bia_percentual_gordura, unidade: "%", origem: "informado", fonte: aparelho });
    if (p.antropometria.massa != null) {
      const m = massasDoPercentual(p.antropometria.massa, bia.bia_percentual_gordura);
      out.push({ codigo: "massa_gorda:bia", rotulo: "Massa de gordura (bioimpedância)", valor: m.massaGordura, unidade: "kg", origem: "calculado", fonte: "Peso × %G da bioimpedância ÷ 100" });
      out.push({ codigo: "massa_magra:bia", rotulo: "Massa livre de gordura (bioimpedância)", valor: m.massaLivreGordura, unidade: "kg", origem: "calculado", fonte: "Peso − massa de gordura" });
    }
  }
  if (bia.bia_massa_muscular != null) {
    out.push({ codigo: "massa_muscular:bia", rotulo: "Massa muscular", valor: bia.bia_massa_muscular, unidade: "kg", origem: "informado", fonte: aparelho });
  }
  return out;
}

export const NOME_ORIGEM: Record<Origem, string> = {
  calculado: "calculado das medidas",
  estimado: "estimativa por equação",
  informado: "informado pelo aparelho",
};

/* ------------------------------------------------------------------ */
/* Comparação entre duas avaliações                                    */
/* ------------------------------------------------------------------ */

export interface AvaliacaoComparavel {
  id: string;
  realizada_em: string;
  respostas: Parameters<typeof respostasDoTeste>[0];
  resultados: readonly ResultadoLido[];
}

export type Direcao = "aumento" | "reducao" | "estavel";

export interface LinhaComparacao {
  grupo: string;
  codigo: string;
  rotulo: string;
  unidade: string;
  antes?: number;
  depois?: number;
  diferenca?: number;
  diferencaPercentual?: number;
  direcao?: Direcao;
  observacao?: string;
}

/**
 * Variação abaixo destes limites é mostrada como estável. São limites de
 * apresentação (ajustáveis pelo responsável técnico), não um julgamento.
 */
export const LIMITE_ESTAVEL: Record<string, number> = { kg: 0.2, cm: 0.5, "%": 0.5, "kg/m²": 0.1, "": 0.01 };

export function direcao(diferenca: number, unidade: string): Direcao {
  const limite = LIMITE_ESTAVEL[unidade] ?? 0;
  if (Math.abs(diferenca) < limite) return "estavel";
  return diferenca > 0 ? "aumento" : "reducao";
}

function linha(grupo: string, codigo: string, rotulo: string, unidade: string, antes?: number, depois?: number, observacao?: string): LinhaComparacao {
  const l: LinhaComparacao = { grupo, codigo, rotulo, unidade, antes, depois, observacao };
  if (antes != null && depois != null) {
    l.diferenca = depois - antes;
    l.diferencaPercentual = antes !== 0 ? (l.diferenca / antes) * 100 : undefined;
    l.direcao = direcao(l.diferenca, unidade);
  }
  return l;
}

const consolidar = (campos: readonly CampoTeste[], a: AvaliacaoComparavel, teste: string): Record<string, number> =>
  consolidarRespostas(campos, respostasDoTeste(a.respostas, teste) as Resposta[]);

/**
 * Compara duas avaliações (a mais antiga primeiro). % de gordura e massas só
 * são comparados dentro do mesmo protocolo; protocolos diferentes aparecem
 * sem diferença e com o aviso.
 */
export function compararAvaliacoes(p: {
  antes: AvaliacaoComparavel;
  depois: AvaliacaoComparavel;
  camposAntropometria: readonly CampoTeste[];
  camposBioimpedancia?: readonly CampoTeste[];
  nomesProtocolo: Record<string, string>;
}): LinhaComparacao[] {
  const [antes, depois] = new Date(p.antes.realizada_em) <= new Date(p.depois.realizada_em) ? [p.antes, p.depois] : [p.depois, p.antes];
  const ma = consolidar(p.camposAntropometria, antes, "antropometria");
  const md = consolidar(p.camposAntropometria, depois, "antropometria");
  const out: LinhaComparacao[] = [];

  out.push(linha("Dados gerais", "massa", "Peso", "kg", ma.massa, md.massa));
  const ia = Object.fromEntries(indicadoresAntropometricos(ma).map((i) => [i.codigo, i.valor]));
  const id = Object.fromEntries(indicadoresAntropometricos(md).map((i) => [i.codigo, i.valor]));
  out.push(linha("Dados gerais", "imc", "IMC", "kg/m²", ia.imc, id.imc));
  out.push(linha("Dados gerais", "rcq", "Relação cintura-quadril", "", ia.rcq, id.rcq));
  out.push(linha("Dados gerais", "rce", "Relação cintura-estatura", "", ia.rce, id.rce));

  // Composição por protocolo.
  const protA = new Set(antes.resultados.filter((r) => r.protocolo_codigo).map((r) => r.protocolo_codigo));
  const protD = new Set(depois.resultados.filter((r) => r.protocolo_codigo).map((r) => r.protocolo_codigo));
  const valor = (a: AvaliacaoComparavel, prot: string, c: string) => {
    const r = a.resultados.find((x) => x.protocolo_codigo === prot && x.codigo === c);
    return r ? Number(r.valor) : undefined;
  };
  for (const prot of [...new Set([...protA, ...protD])]) {
    const nome = p.nomesProtocolo[prot] ?? prot;
    const nos2 = protA.has(prot) && protD.has(prot);
    const obs = nos2 ? undefined : "Protocolo usado em só uma das avaliações; compare pelo mesmo protocolo.";
    const grupo = `Composição corporal (${nome})`;
    out.push(linha(grupo, `percentual_gordura:${prot}`, "% de gordura", "%", valor(antes, prot, "percentual_gordura"), valor(depois, prot, "percentual_gordura"), obs));
    out.push(linha(grupo, `massa_gorda:${prot}`, "Massa de gordura", "kg", valor(antes, prot, "massa_gorda"), valor(depois, prot, "massa_gorda"), obs));
    out.push(linha(grupo, `massa_magra:${prot}`, "Massa livre de gordura", "kg", valor(antes, prot, "massa_magra"), valor(depois, prot, "massa_magra"), obs));
  }

  if (p.camposBioimpedancia) {
    const ba = consolidar(p.camposBioimpedancia, antes, "bioimpedancia");
    const bd = consolidar(p.camposBioimpedancia, depois, "bioimpedancia");
    if ([ba, bd].some((x) => x.bia_percentual_gordura != null || x.bia_massa_muscular != null)) {
      const g = "Bioimpedância (valores do aparelho)";
      out.push(linha(g, "bia_percentual_gordura", "% de gordura", "%", ba.bia_percentual_gordura, bd.bia_percentual_gordura));
      out.push(linha(g, "bia_massa_muscular", "Massa muscular", "kg", ba.bia_massa_muscular, bd.bia_massa_muscular));
    }
  }

  for (const g of GRUPOS_PERIMETROS) {
    for (const codigo of g.campos) {
      const campo = p.camposAntropometria.find((c) => c.codigo === codigo);
      if (!campo) continue;
      const rotulo = (ROTULO_PERIMETRO[codigo] ?? campo.rotulo).replace(" (opcional)", "");
      for (const lado of campo.lados ? ["D", "E"] : [""]) {
        const k = lado ? `${codigo}_${lado}` : codigo;
        if (ma[k] == null && md[k] == null) continue;
        out.push(linha(`Circunferências: ${g.nome.toLowerCase()}`, k, `${rotulo}${lado === "D" ? " direito" : lado === "E" ? " esquerdo" : ""}`, "cm", ma[k], md[k]));
      }
    }
  }
  return out.filter((l) => l.antes != null || l.depois != null);
}

export const SIMBOLO_DIRECAO: Record<Direcao, string> = { aumento: "▲", reducao: "▼", estavel: "=" };
export const NOME_DIRECAO: Record<Direcao, string> = { aumento: "aumentou", reducao: "reduziu", estavel: "estável" };

/** Formata número no padrão brasileiro. */
export function num(v: number | undefined | null, casas = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function casasDaUnidade(unidade: string): number {
  return unidade === "" ? 2 : 1;
}

/** Diferença com sinal, para leitura rápida: "+1,2 kg", "−0,5 cm". */
export function diferencaTexto(l: LinhaComparacao): string {
  if (l.diferenca == null) return "—";
  const casas = casasDaUnidade(l.unidade);
  const sinal = l.diferenca > 0 ? "+" : l.diferenca < 0 ? "−" : "";
  return `${sinal}${num(Math.abs(l.diferenca), casas)}${l.unidade ? ` ${l.unidade}` : ""}`;
}

/** Idade completa em anos numa data (as duas em AAAA-MM-DD ou ISO). */
export function idadeEm(nascimento: string, data: string | Date): number {
  const n = new Date(`${nascimento.slice(0, 10)}T12:00:00`);
  const d = typeof data === "string" ? new Date(data) : data;
  let idade = d.getFullYear() - n.getFullYear();
  const m = d.getMonth() - n.getMonth();
  if (m < 0 || (m === 0 && d.getDate() < n.getDate())) idade -= 1;
  return idade;
}

/** Valor para <input type="datetime-local"> no fuso de Brasília. */
export function paraDataHoraLocal(iso: string): string {
  const partes = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return partes.replace(" ", "T");
}

/** "2025-06-19T10:00" (horário de Brasília) → ISO com fuso. Brasil sem horário de verão desde 2019. */
export function deDataHoraLocal(v: string): string {
  return new Date(`${v}:00-03:00`).toISOString();
}

export function dataHoraBR(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}
