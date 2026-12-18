/**
 * Ciclo da avaliação física (diferencial 1, "avaliação física viva"): cada
 * avaliação presencial abre um ciclo com metas do profissional, treino ligado
 * e reavaliação marcada. Regras de exibição; os dados vêm de saude.ciclo_atual.
 *
 * Texto sempre neutro: o app mostra quanto variou e quanto falta para o alvo
 * combinado com o profissional, nunca "melhorou", "piorou" ou "emagreceu".
 */

export interface MetaCiclo {
  ordem: number;
  indicador: string;
  rotulo: string;
  unidade: string;
  valor_inicial: number | null;
  valor_alvo: number;
  prazo: string;
}

export interface Ciclo {
  avaliacao: { id: string; realizada_em: string; profissional: string | null; origem: string };
  inicio: string;
  proxima_reavaliacao: string;
  intervalo_dias: number;
  treinos_desde: number;
  programa: { id: string; nome: string; publicado_em: string; da_avaliacao: boolean } | null;
  loja: { id: string; nome: string; cidade: string | null; uf: string | null } | null;
  metas: MetaCiclo[];
}

/** Indicador que o profissional pode escolher como meta (vem da comparação de avaliações). */
export interface IndicadorMeta {
  codigo: string;
  rotulo: string;
  unidade: string;
  grupo: string;
  valor: number;
}

export const MAX_METAS = 3;

const DIA = 86400000;
const meioDia = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).getTime();

/** Dias inteiros de `de` até `ate` (datas ISO); negativo se já passou. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((meioDia(ate) - meioDia(de)) / DIA);
}

/** Andamento do ciclo entre a avaliação e a reavaliação prevista (0 a 1). */
export function andamentoCiclo(c: Pick<Ciclo, "inicio" | "proxima_reavaliacao">, hoje: string) {
  const total = Math.max(1, diasEntre(c.inicio, c.proxima_reavaliacao));
  const passados = diasEntre(c.inicio, hoje);
  const faltam = diasEntre(hoje, c.proxima_reavaliacao);
  return { fracao: Math.min(1, Math.max(0, passados / total)), faltam, atrasada: faltam < -7 };
}

/** Frase curta sobre a reavaliação, para o aluno. */
export function textoReavaliacao(faltam: number): string {
  if (faltam > 15) return `Reavaliação em ${faltam} dias`;
  if (faltam > 1) return `Reavaliação em ${faltam} dias: hora de marcar na loja`;
  if (faltam === 1) return "Reavaliação amanhã";
  if (faltam === 0) return "Reavaliação prevista para hoje";
  if (faltam >= -7) return "Reavaliação no prazo até esta semana";
  return "Reavaliação atrasada: combine uma nova data";
}

const casas = (unidade: string) => (unidade === "" ? 2 : 1);

export function formatarValor(valor: number, unidade: string): string {
  const n = valor.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas(unidade) });
  return unidade ? `${n} ${unidade}` : n;
}

/**
 * Situação de uma meta a partir de um valor medido depois do início do ciclo
 * (por exemplo, numa avaliação online). Sem medida nova, mostra só o ponto de
 * partida e o alvo.
 */
export function situacaoMeta(meta: MetaCiclo, atual?: number | null) {
  const inicial = meta.valor_inicial ?? undefined;
  const alvo = Number(meta.valor_alvo);
  const temAtual = atual != null && Number.isFinite(atual);
  const referencia = temAtual ? Number(atual) : inicial;
  const distanciaTotal = inicial != null ? Math.abs(alvo - inicial) : undefined;
  const falta = referencia != null ? Math.abs(alvo - referencia) : undefined;
  let fracao: number | undefined;
  if (inicial != null && referencia != null && distanciaTotal) {
    const andou = (referencia - inicial) * Math.sign(alvo - inicial);
    fracao = Math.min(1, Math.max(0, andou / distanciaTotal));
  } else if (distanciaTotal === 0) {
    fracao = 1;
  }
  const alcancada = falta != null && falta < 1e-9 ? true : fracao === 1;
  return { inicial, alvo, atual: temAtual ? Number(atual) : undefined, falta, fracao, alcancada };
}

/** Texto neutro da meta: "Cintura: de 90 cm para 86 cm até 15/03". */
export function textoMeta(meta: MetaCiclo): string {
  const prazo = new Date(`${meta.prazo}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const de = meta.valor_inicial != null ? `de ${formatarValor(Number(meta.valor_inicial), meta.unidade)} ` : "";
  return `${meta.rotulo}: ${de}para ${formatarValor(Number(meta.valor_alvo), meta.unidade)} até ${prazo}`;
}

/**
 * Monta as metas a gravar a partir do formulário do profissional: só linhas
 * com indicador e alvo, até 3, com rótulo, unidade e valor inicial copiados
 * do indicador medido na avaliação do ciclo.
 */
export function montarMetas(
  linhas: { indicador: string; alvo: string; prazo: string }[],
  indicadores: IndicadorMeta[],
): { metas: Omit<MetaCiclo, "ordem">[]; erro?: string } {
  const metas: Omit<MetaCiclo, "ordem">[] = [];
  const usados = new Set<string>();
  for (const l of linhas) {
    if (!l.indicador) continue;
    const ind = indicadores.find((i) => i.codigo === l.indicador);
    if (!ind) return { metas: [], erro: "Indicador não encontrado nesta avaliação." };
    if (usados.has(ind.codigo)) return { metas: [], erro: `"${ind.rotulo}" aparece em mais de uma meta.` };
    const alvo = Number(l.alvo.replace(",", "."));
    if (!l.alvo.trim() || !Number.isFinite(alvo)) return { metas: [], erro: `Informe o valor-alvo de "${ind.rotulo}".` };
    if (!l.prazo) return { metas: [], erro: `Informe o prazo de "${ind.rotulo}".` };
    usados.add(ind.codigo);
    metas.push({ indicador: ind.codigo, rotulo: ind.rotulo, unidade: ind.unidade, valor_inicial: ind.valor, valor_alvo: alvo, prazo: l.prazo });
  }
  if (metas.length > MAX_METAS) return { metas: [], erro: `Defina até ${MAX_METAS} metas.` };
  return { metas };
}
