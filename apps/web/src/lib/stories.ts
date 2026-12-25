/** Conteúdo do card de conquista para Stories (1080 × 1920). Sem dados de saúde. */

export interface ConquistaCard {
  tipo: string;
  titulo: string;
  detalhe: string;
  valor: string;
}

export interface DadosCard {
  nome: string;
  comunidade: string | null;
  conquista: ConquistaCard;
  semanas: number;
  totalTreinos: number;
  nivel: string;
}

/** Linha de cima (pequena) e destaque (enorme) do card. */
export function chamadaDoCard(c: ConquistaCard): { linha: string; destaque: string } {
  switch (c.tipo) {
    case "nivel":
      return { linha: "Cheguei ao nível", destaque: c.valor };
    case "semanas":
      return { linha: "Na meta há", destaque: `${c.valor} semanas` };
    case "treinos":
      return { linha: "Já são", destaque: `${c.valor} treinos` };
    case "desafio":
      return { linha: "Desafio concluído", destaque: c.valor };
    case "temporada":
      return { linha: "Ganhei o selo", destaque: c.valor };
    case "pre_save":
      return { linha: "Fiz o pré-save", destaque: c.valor };
    default:
      return { linha: "Nova conquista", destaque: c.titulo };
  }
}

/** Tamanho do destaque para caber em 1 ou 2 linhas no card. */
export function tamanhoDestaque(texto: string): number {
  const n = texto.length;
  if (n <= 6) return 300;
  if (n <= 10) return 220;
  if (n <= 16) return 160;
  return 120;
}

export function primeiroEUltimoNome(nome: string): string {
  const p = nome.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : (p[0] ?? "");
}
