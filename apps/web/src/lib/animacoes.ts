/**
 * Animações demonstrativas dos exercícios: rótulos dos músculos e o casamento
 * dos arquivos de um pacote de animações com o catálogo. Funções puras.
 */

export const MUSCULOS: Record<string, string> = {
  peitoral: "Peitoral",
  peitoral_superior: "Peitoral superior",
  deltoide_anterior: "Ombro (frente)",
  deltoide_lateral: "Ombro (lateral)",
  deltoide_posterior: "Ombro (posterior)",
  trapezio: "Trapézio",
  dorsal: "Dorsal",
  romboides: "Romboides",
  lombar: "Lombar",
  biceps: "Bíceps",
  braquial: "Braquial",
  triceps: "Tríceps",
  antebraco: "Antebraço",
  abdomen: "Abdômen",
  obliquos: "Oblíquos",
  gluteo_maximo: "Glúteo máximo",
  gluteo_medio: "Glúteo médio",
  quadriceps: "Quadríceps",
  isquiotibiais: "Posteriores de coxa",
  adutores: "Adutores",
  panturrilha: "Panturrilha",
  flexores_quadril: "Flexores do quadril",
};

export const nomeMusculo = (m: string) => MUSCULOS[m] ?? m;

/** Formatos aceitos para a animação em loop. */
export const EXTENSOES_ANIMACAO = ["mp4", "webm", "gif"] as const;
export const EXTENSOES_CAPA = ["jpg", "jpeg", "png", "webp"] as const;

export const ehVideo = (caminho: string) => /\.(mp4|webm)(\?|$)/i.test(caminho);

/** Minúsculas, sem acento e só letras/números separados por espaço. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Nome do exercício a partir do nome do arquivo ("ez-barbell_lying-triceps-extension.mp4"). */
export function nomeDoArquivo(arquivo: string): string {
  const base = arquivo.split(/[\\/]/).pop() ?? arquivo;
  return normalizar(
    base
      .replace(/\.[a-z0-9]+$/i, "")
      // sufixos comuns de pacotes: tema, tamanho, versão, gênero
      .replace(/[-_ ](dark|light|male|female|loop|hd|4k|\d{3,4}p|\d{3,4}x\d{3,4}|v\d+)$/gi, "")
      .replace(/[-_ ](dark|light|male|female|loop|hd|4k|\d{3,4}p|\d{3,4}x\d{3,4}|v\d+)$/gi, ""),
  );
}

export interface ExercicioCatalogo {
  id: string;
  nome: string;
  nomes_alternativos: string[];
}

/**
 * Exercício do catálogo para um arquivo: igualdade com o nome ou um nome
 * alternativo, depois a maior sobreposição de palavras (mínimo de 80%).
 */
export function casarArquivo<T extends ExercicioCatalogo>(arquivo: string, catalogo: T[]): T | null {
  const alvo = nomeDoArquivo(arquivo);
  if (!alvo) return null;
  const nomes = (e: T) => [e.nome, ...e.nomes_alternativos].map(normalizar);
  const exato = catalogo.find((e) => nomes(e).includes(alvo));
  if (exato) return exato;
  const palavras = new Set(alvo.split(" "));
  let melhor: { e: T; nota: number } | null = null;
  for (const e of catalogo) {
    for (const n of nomes(e)) {
      const outras = n.split(" ");
      const comuns = outras.filter((p) => palavras.has(p)).length;
      const nota = comuns / Math.max(palavras.size, outras.length);
      if (nota >= 0.8 && (!melhor || nota > melhor.nota)) melhor = { e, nota };
    }
  }
  return melhor?.e ?? null;
}

/** Agrupa os arquivos de um pacote por exercício: animação + capa com o mesmo nome base. */
export function agruparArquivos(nomes: string[]): { base: string; animacao?: string; capa?: string }[] {
  const grupos = new Map<string, { base: string; animacao?: string; capa?: string }>();
  for (const n of nomes) {
    const ext = (n.split(".").pop() ?? "").toLowerCase();
    const tipo = (EXTENSOES_ANIMACAO as readonly string[]).includes(ext)
      ? "animacao"
      : (EXTENSOES_CAPA as readonly string[]).includes(ext)
        ? "capa"
        : null;
    if (!tipo) continue;
    const base = nomeDoArquivo(n);
    const g = grupos.get(base) ?? { base };
    // Se houver MP4 e GIF do mesmo exercício, fica o vídeo (mais leve e nítido).
    if (tipo === "capa" || !g.animacao || (ehVideo(n) && !ehVideo(g.animacao))) g[tipo] = n;
    grupos.set(base, g);
  }
  return [...grupos.values()].filter((g) => g.animacao).sort((a, b) => a.base.localeCompare(b.base));
}
