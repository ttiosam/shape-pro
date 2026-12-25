/** Temporadas temáticas: tipos, medidas das artes e textos. As regras ficam no banco (schema loja). */

export const BUCKET_TEMPORADAS = "temporadas";

/** Vídeos da temporada: medida, limite de peso e dica mostrada no admin. */
export const VIDEOS = {
  video: { nome: "Vídeo de lançamento", largura: 1080, altura: 1920, mb: 50, dica: "MP4 vertical de até 50 MB. Horizontal também funciona. Aceita link do YouTube." },
  trecho: { nome: "Trecho do vídeo no banner", largura: 1080, altura: 720, mb: 8, dica: "MP4 (H.264) de 6 a 10 segundos e até 8 MB. Toca sem som e recomeça sozinho." },
} as const;
export type TipoVideo = keyof typeof VIDEOS;

export interface ProdutoTemporada {
  id: string;
  nome: string;
  descricao: string | null;
  foto_path: string | null;
  preco_centavos: number | null;
  abre_geral: string | null;
  abre_para_mim: string | null;
  aberto: boolean;
  horas_reserva: number;
  acessos: { plano: string; dias_antes: number; abre: string | null; meu: boolean }[];
  tamanhos: { tamanho: string; tem: boolean }[];
  pre_save: string | null;
  retiradas: number;
  pode_reservar_mais: boolean;
  reservas: { id: string; codigo: string; tamanho: string; valida_ate: string; loja: string }[];
}

export interface ConteudoTemporada {
  id: string;
  titulo: string;
  texto: string | null;
  imagem_path: string | null;
  quando: string | null;
  onde: string | null;
  link_url: string | null;
  link_texto: string | null;
}

/** Tamanho gravado para produtos que não têm tamanhos (garrafa, kit, ingresso). */
export const TAMANHO_UNICO = "Único";
export const semTamanhos = (p: Pick<ProdutoTemporada, "tamanhos">) => p.tamanhos.length === 1 && p.tamanhos[0]!.tamanho === TAMANHO_UNICO;

export interface Temporada {
  id: string;
  numero: number;
  nome: string;
  chamada: string | null;
  inicio: string;
  fim: string;
  status: "rascunho" | "publicada";
  hoje: string;
  banner_path: string | null;
  banner_video_path: string | null;
  capa_path: string | null;
  selo_path: string | null;
  video_path: string | null;
  video_youtube: string | null;
  video_capa_path: string | null;
  missoes: { treinos_meta: number | null; treinos: number; semanas_meta: number | null; semanas: number };
  selo_em: string | null;
  conteudos: ConteudoTemporada[];
  produtos: ProdutoTemporada[];
}

/** Medidas de cada arte, mostradas no admin e usadas para ajustar a imagem no envio. */
export const ARTES = {
  banner: { nome: "Banner do Início", largura: 1080, altura: 720, dica: "JPG ou PNG. Com o trecho em vídeo, vira a imagem de abertura dele." },
  capa: { nome: "Capa da página da temporada", largura: 1080, altura: 1080, dica: "JPG ou PNG. Inclua o nome da temporada na arte." },
  conteudo: { nome: "Imagem do conteúdo", largura: 1080, altura: 720, dica: "JPG ou PNG." },
  foto: { nome: "Foto do produto", largura: 1080, altura: 1080, dica: "JPG ou PNG, com o produto centralizado." },
  video_capa: { nome: "Capa do vídeo", largura: 1080, altura: 1920, dica: "JPG ou PNG. Aparece antes de apertar o play." },
  selo: { nome: "Selo da temporada", largura: 512, altura: 512, dica: "PNG com fundo transparente." },
} as const;
export type TipoArte = keyof typeof ARTES;

/** A proporção bate com a da arte pedida (tolerância de 2%)? */
export function proporcaoCerta(tipo: TipoArte, largura: number, altura: number): boolean {
  const a = ARTES[tipo];
  return Math.abs(largura / altura / (a.largura / a.altura) - 1) <= 0.02;
}

/** Maior recorte central com a proporção da arte (como object-fit: cover). */
export function recorteCentral(tipo: TipoArte, largura: number, altura: number) {
  const alvo = ARTES[tipo].largura / ARTES[tipo].altura;
  const l = Math.min(largura, altura * alvo);
  const a = l / alvo;
  return { x: (largura - l) / 2, y: (altura - a) / 2, largura: l, altura: a };
}

export function urlTemporada(path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return path && base ? `${base}/storage/v1/object/public/${BUCKET_TEMPORADAS}/${path}` : null;
}

/** Código do vídeo em links do YouTube (watch, youtu.be, shorts, embed) ou null. */
export function idYoutube(link: string): string | null {
  const m = link.trim().match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
  return m?.[1] ?? null;
}

const FUSO = "America/Sao_Paulo";

/** "4 de fevereiro" (instante, no horário de Brasília). */
export function diaPorExtenso(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: FUSO }).format(new Date(iso));
}
/** "4 fev" */
export function diaCurto(iso: string): string {
  const [d, m] = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: FUSO })
    .formatToParts(new Date(iso))
    .filter((p) => p.type !== "literal")
    .map((p) => p.value.replace(".", ""));
  return `${d} ${m}`;
}
/** "04/02, 10:00" */
export function diaEHora(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: FUSO }).format(new Date(iso));
}
/** Data pura (YYYY-MM-DD) como instante no meio do dia, para as funções acima. */
export const meioDia = (data: string) => `${data}T12:00:00-03:00`;

/** Instante → valor de <input type="datetime-local"> em Brasília, e a volta. */
export function paraCampo(iso: string | null): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}
export function doCampo(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor) ? `${valor}:00-03:00` : null;
}

const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/** Semana atual, total de semanas e fração do período já passada. */
export function andamento(t: Pick<Temporada, "inicio" | "fim" | "hoje">) {
  const total = dias(t.inicio, t.fim) + 1;
  const passados = Math.min(total, Math.max(0, dias(t.inicio, t.hoje) + 1));
  const semanas = Math.ceil(total / 7);
  return { semana: Math.min(semanas, Math.max(1, Math.ceil(passados / 7))), semanas, fracao: passados / total, comecou: passados > 0, acabou: t.hoje > t.fim };
}

/** Situação do produto para esta pessoa. */
export function chamadaDoProduto(p: ProdutoTemporada | undefined, hoje: string): string | null {
  if (!p) return null;
  if (p.reservas.length > 0) return `reservado até ${diaEHora(p.reservas[0]!.valida_ate)}`;
  if (p.retiradas > 0 && !p.pode_reservar_mais) return "já é seu";
  if (p.aberto && p.preco_centavos) return p.tamanhos.some((t) => t.tem) ? "aberto para você" : "esgotado";
  if (!p.abre_para_mim || !p.preco_centavos) return "faça o pré-save";
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(p.abre_para_mim));
  const n = dias(hoje, dia);
  if (n <= 0) return "abre para você hoje";
  return n === 1 ? "abre para você amanhã" : `abre para você em ${n} dias`;
}
