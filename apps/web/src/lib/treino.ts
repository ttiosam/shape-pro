/**
 * Regras de treino usadas no editor (profissional) e na execução (aluno).
 * Funções puras.
 */
import { formatarPace } from "@shape/protocolos";

export const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export const GRUPOS: Record<string, string> = {
  peito: "Peito",
  costas: "Costas",
  ombros: "Ombros",
  biceps: "Bíceps",
  triceps: "Tríceps",
  antebraco: "Antebraço",
  abdomen: "Abdômen",
  lombar: "Lombar",
  quadriceps: "Quadríceps",
  posteriores: "Posteriores de coxa",
  gluteos: "Glúteos",
  panturrilha: "Panturrilha",
  corpo_inteiro: "Corpo inteiro",
  cardio: "Cardio",
  mobilidade: "Mobilidade",
};

export const MODALIDADES: Record<string, string> = {
  corrida: "Corrida",
  caminhada: "Caminhada",
  bicicleta: "Bicicleta",
  natacao: "Natação",
  eliptico: "Elíptico",
  remo: "Remo",
  outro: "Outro",
};

export interface ExercicioPrescrito {
  exercicio_id: string;
  alternativo_id?: string | null;
  metodo: string;
  grupo: number;
  series: number;
  repeticoes: string;
  carga_kg?: number | null;
  descanso_s: number;
  cadencia?: string | null;
  observacoes?: string | null;
}

export interface TreinoEditor {
  nome: string;
  dias_semana: number[];
  observacoes?: string | null;
  exercicios: ExercicioPrescrito[];
}

export interface BlocoAerobico {
  tipo: "continuo" | "intervalado";
  distancia_km?: number | null;
  tempo_min?: number | null;
  pace_min_km?: number | null;
  zona?: number | null;
  repeticoes?: number | null;
  recuperacao_min?: number | null;
}

export interface Aerobico {
  nome: string;
  modalidade: string;
  dias_semana: number[];
  blocos: BlocoAerobico[];
  observacoes?: string | null;
}

export interface EstruturaPrograma {
  nome: string;
  objetivo?: string | null;
  inicio?: string | null;
  fim?: string | null;
  observacoes?: string | null;
  treinos: TreinoEditor[];
  aerobicos: Aerobico[];
}

export const REPETICOES_VALIDAS = /^([0-9]{1,3}(-[0-9]{1,3})?|[0-9]{1,4}s|falha)$/;

/** Problemas que impedem salvar ou publicar (mesmas regras do banco, com mensagens para a tela). */
export function validarPrograma(p: EstruturaPrograma, paraPublicar = false): string[] {
  const erros: string[] = [];
  if (p.nome.trim().length < 2) erros.push("Dê um nome ao treino.");
  if (p.inicio && p.fim && p.fim < p.inicio) erros.push("A data de fim é antes do início.");
  p.treinos.forEach((t, i) => {
    const nome = t.nome.trim() || `Treino ${i + 1}`;
    if (!t.nome.trim()) erros.push(`O treino ${i + 1} está sem nome.`);
    t.exercicios.forEach((e, j) => {
      const onde = `${nome}, exercício ${j + 1}`;
      if (!e.exercicio_id) erros.push(`${onde}: escolha o exercício.`);
      if (!(e.series >= 1 && e.series <= 20)) erros.push(`${onde}: séries entre 1 e 20.`);
      if (!REPETICOES_VALIDAS.test(e.repeticoes.trim())) erros.push(`${onde}: repetições como 10, 8-12, 30s ou falha.`);
      if (e.descanso_s < 0 || e.descanso_s > 600) erros.push(`${onde}: descanso entre 0 e 600 s.`);
      if (e.carga_kg != null && e.carga_kg < 0) erros.push(`${onde}: carga não pode ser negativa.`);
      if (e.alternativo_id && e.alternativo_id === e.exercicio_id) erros.push(`${onde}: o alternativo é o próprio exercício.`);
    });
  });
  p.aerobicos.forEach((a, i) => {
    if (!a.nome.trim()) erros.push(`A planilha aeróbica ${i + 1} está sem nome.`);
    if (a.blocos.length === 0) erros.push(`${a.nome || `Aeróbico ${i + 1}`}: inclua ao menos um bloco.`);
  });
  if (paraPublicar && !p.treinos.some((t) => t.exercicios.length) && p.aerobicos.length === 0) {
    erros.push("Inclua ao menos um exercício ou uma planilha aeróbica.");
  }
  return erros;
}

/** Faixa de repetições: "8-12" → {min 8, max 12}; "30s" → tempo; "falha". */
export function lerRepeticoes(r: string): { min: number; max: number } | { segundos: number } | "falha" | null {
  const t = r.trim();
  if (t === "falha") return "falha";
  const seg = /^(\d+)s$/.exec(t);
  if (seg) return { segundos: Number(seg[1]) };
  const faixa = /^(\d+)(?:-(\d+))?$/.exec(t);
  if (!faixa) return null;
  const min = Number(faixa[1]);
  return { min, max: faixa[2] ? Number(faixa[2]) : min };
}

/** Texto curto da prescrição: "4 × 8-12 · 40 kg · descanso 1:30". */
export function descreverPrescricao(e: Pick<ExercicioPrescrito, "series" | "repeticoes" | "carga_kg" | "descanso_s">): string {
  const partes = [`${e.series} × ${e.repeticoes === "falha" ? "até a falha" : e.repeticoes}`];
  if (e.carga_kg != null) partes.push(`${String(e.carga_kg).replace(".", ",")} kg`);
  if (e.descanso_s > 0) partes.push(`descanso ${formatarTempo(e.descanso_s)}`);
  return partes.join(" · ");
}

export function formatarTempo(segundos: number): string {
  const m = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} s`;
}

/** Rótulos de agrupamento: exercícios com o mesmo grupo (>0) recebem 1A, 1B... */
export function rotulosDeGrupo(exercicios: readonly Pick<ExercicioPrescrito, "grupo">[]): string[] {
  const letras: Record<number, number> = {};
  let numero = 0;
  const numeroDoGrupo: Record<number, number> = {};
  return exercicios.map((e) => {
    if (e.grupo > 0) {
      if (numeroDoGrupo[e.grupo] == null) {
        numero += 1;
        numeroDoGrupo[e.grupo] = numero;
      }
      letras[e.grupo] = (letras[e.grupo] ?? 0) + 1;
      return `${numeroDoGrupo[e.grupo]}${String.fromCharCode(64 + letras[e.grupo]!)}`;
    }
    numero += 1;
    return String(numero);
  });
}

/** Volume (repetições × carga) de séries registradas. */
export function volume(series: readonly { repeticoes?: number | null; carga_kg?: number | null }[]): number {
  return series.reduce((s, x) => s + (x.repeticoes ?? 0) * (x.carga_kg ?? 0), 0);
}

/** Completa o bloco aeróbico: com dois de (distância, tempo, pace) calcula o terceiro. */
export function completarBloco(b: BlocoAerobico): BlocoAerobico & { pace_texto?: string } {
  const r: BlocoAerobico & { pace_texto?: string } = { ...b };
  const d = b.distancia_km ?? null;
  const t = b.tempo_min ?? null;
  const p = b.pace_min_km ?? null;
  if (d && t && !p) r.pace_min_km = t / d;
  else if (d && p && !t) r.tempo_min = d * p;
  else if (t && p && !d) r.distancia_km = t / p;
  if (r.pace_min_km) r.pace_texto = formatarPace(r.pace_min_km);
  return r;
}

/** Descrição do bloco aeróbico para o aluno. */
export function descreverBloco(b: BlocoAerobico): string {
  const c = completarBloco(b);
  const partes: string[] = [];
  if (b.tipo === "intervalado" && b.repeticoes) partes.push(`${b.repeticoes} ×`);
  if (c.distancia_km) partes.push(`${Number(c.distancia_km.toFixed(2)).toString().replace(".", ",")} km`);
  if (c.tempo_min) partes.push(formatarTempo(c.tempo_min * 60).replace(/^(\d+):(\d\d)$/, "$1min$2s").replace("min00s", " min"));
  if (c.pace_texto) partes.push(`pace ${c.pace_texto}`);
  if (b.zona) partes.push(`zona ${b.zona}`);
  if (b.tipo === "intervalado" && b.recuperacao_min) partes.push(`recuperação ${formatarTempo(b.recuperacao_min * 60)}`);
  return partes.join(" · ");
}

/** Treino sugerido para hoje: o primeiro marcado para o dia; senão o seguinte ao último feito. */
export function treinoDoDia<T extends { id: string; dias_semana: number[] }>(treinos: readonly T[], hoje: Date, ultimoFeito?: string | null): T | null {
  if (treinos.length === 0) return null;
  const dia = hoje.getDay();
  const doDia = treinos.find((t) => t.dias_semana.includes(dia));
  if (doDia) return doDia;
  const i = treinos.findIndex((t) => t.id === ultimoFeito);
  return treinos[(i + 1) % treinos.length]!;
}

/** "6:30" → 6,5 min/km; "6" → 6. */
export function lerPace(texto: string): number | null {
  const t = texto.trim();
  const m = /^(\d{1,2})(?::([0-5]\d))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
}

/** 6,5 → "6:30". */
export function escreverPace(minPorKm: number | null | undefined): string {
  if (!minPorKm) return "";
  let m = Math.floor(minPorKm);
  let s = Math.round((minPorKm - m) * 60);
  if (s === 60) {
    m += 1;
    s = 0;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Liga ou desliga "em sequência com o anterior" (bi-set, tri-set, circuito), renumerando os grupos. */
export function alternarSequencia<T extends { grupo: number }>(lista: readonly T[], i: number, junto: boolean): T[] {
  const marcas = lista.map((e, j) => (j === 0 ? false : j === i ? junto : e.grupo > 0 && e.grupo === lista[j - 1]!.grupo));
  let grupo = 0;
  return lista.map((e, j) => {
    const comProximo = j + 1 < lista.length && marcas[j + 1];
    if (marcas[j]) return { ...e, grupo };
    if (comProximo) {
      grupo += 1;
      return { ...e, grupo };
    }
    return { ...e, grupo: 0 };
  });
}

/** Repetições sugeridas no registro da série: topo da faixa; tempo e falha ficam em branco. */
export function repeticoesPadrao(r: string): number | null {
  const l = lerRepeticoes(r);
  return l && typeof l === "object" && "max" in l ? l.max : null;
}

export interface SerieFeita {
  repeticoes: number | null;
  carga_kg: number | null;
  trocou: boolean;
}

/** Progresso da execução: séries feitas sobre séries prescritas e volume em kg. */
export function progressoExecucao(
  exercicios: readonly { id: string; series: number }[],
  feitas: Readonly<Record<string, SerieFeita>>,
): { feitas: number; total: number; volume_kg: number } {
  const total = exercicios.reduce((s, e) => s + e.series, 0);
  const ids = new Set(exercicios.map((e) => e.id));
  const lista = Object.entries(feitas)
    .filter(([k]) => ids.has(k.split(":")[0]!))
    .map(([, v]) => v);
  return { feitas: lista.length, total, volume_kg: volume(lista) };
}

export const chaveSerie = (treinoExercicioId: string, serie: number) => `${treinoExercicioId}:${serie}`;
