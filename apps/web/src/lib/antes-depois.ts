/** Imagem de antes e depois das comunidades: textos, enquadramento e medidas. Sem navegador aqui. */

export const BUCKET_COMUNIDADE = "comunidade";

export const FORMATOS = {
  feed: { nome: "Feed", largura: 1080, altura: 1350 },
  stories: { nome: "Stories", largura: 1080, altura: 1920 },
} as const;
export type Formato = keyof typeof FORMATOS;

/** Zoom de 1 a 3; x e y de -1 a 1 (0 = centro da foto). */
export interface Enquadramento {
  zoom: number;
  x: number;
  y: number;
}
export const ENQUADRAMENTO_INICIAL: Enquadramento = { zoom: 1, x: 0, y: 0 };

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Parte da foto que preenche a moldura, sem deformar e sem sobrar borda. */
export function recorteDaFoto(foto: { largura: number; altura: number }, moldura: { largura: number; altura: number }, e: Enquadramento) {
  const escala = Math.max(moldura.largura / foto.largura, moldura.altura / foto.altura) * limitar(e.zoom, 1, 3);
  const largura = moldura.largura / escala;
  const altura = moldura.altura / escala;
  return {
    x: ((foto.largura - largura) / 2) * (1 + limitar(e.x, -1, 1)),
    y: ((foto.altura - altura) / 2) * (1 + limitar(e.y, -1, 1)),
    largura,
    altura,
    escala,
  };
}

/** Novo enquadramento depois de arrastar a foto `dx`, `dy` pixels da moldura. */
export function arrastar(
  foto: { largura: number; altura: number },
  moldura: { largura: number; altura: number },
  e: Enquadramento,
  dx: number,
  dy: number,
): Enquadramento {
  const r = recorteDaFoto(foto, moldura, e);
  const folgaX = (foto.largura - r.largura) / 2;
  const folgaY = (foto.altura - r.altura) / 2;
  return {
    zoom: e.zoom,
    x: folgaX > 0.5 ? limitar(e.x - dx / r.escala / folgaX, -1, 1) : 0,
    y: folgaY > 0.5 ? limitar(e.y - dy / r.escala / folgaY, -1, 1) : 0,
  };
}

/** "72,5" → 72.5; vazio ou fora de 30 a 300 kg → null. */
export function lerPeso(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!/^\d{2,3}(\.\d+)?$/.test(t)) return null;
  const v = Math.round(Number(t) * 10) / 10;
  return v >= 30 && v <= 300 ? v : null;
}

export const kg = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

export interface Periodo {
  quantidade: number;
  unidade: "semanas" | "meses";
}

export function textoPeriodo(p: Periodo | null): string | null {
  if (!p || !Number.isInteger(p.quantidade) || p.quantidade < 1) return null;
  const um = p.unidade === "semanas" ? "semana" : "mês";
  return `em ${p.quantidade} ${p.quantidade === 1 ? um : p.unidade}`;
}

/** Título da imagem: "Ganhei 8 kg" / "em 12 semanas"; de um cliente, "Ganhou 8 kg". */
export function chamada(antes: number | null, depois: number | null, periodo: Periodo | null, deCliente = false): { linha: string; detalhe: string | null } {
  const detalhe = textoPeriodo(periodo);
  const dif = antes !== null && depois !== null ? Math.round((depois - antes) * 10) / 10 : 0;
  if (dif === 0) return { linha: deCliente ? "Antes e depois" : "Minha evolução", detalhe };
  return { linha: `${deCliente ? (dif > 0 ? "Ganhou" : "Perdeu") : dif > 0 ? "Ganhei" : "Perdi"} ${kg(Math.abs(dif))}`, detalhe };
}

/** Quebra o texto em até `max` linhas; o que não couber termina em reticências. */
export function quebrarLinhas(texto: string, cabe: (t: string) => boolean, max: number): string[] {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.trim().split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (!atual || cabe(tentativa)) atual = tentativa;
    else {
      linhas.push(atual);
      atual = palavra;
    }
  }
  if (atual) linhas.push(atual);
  const visiveis = linhas.slice(0, max);
  return visiveis.map((l, i) => {
    const cortou = i === max - 1 && linhas.length > max;
    let t = l;
    if (!cortou && cabe(t)) return t;
    while (t.length > 1 && !cabe(`${t}…`)) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  });
}

export interface Caixa {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** As duas fotos formam um painel só. Stories deixa livre o topo e o rodapé que o Instagram cobre. */
export function molduras(formato: Formato): { antes: Caixa; depois: Caixa } {
  const base = formato === "feed" ? { y: 286, largura: 474, altura: 904 } : { y: 500, largura: 474, altura: 1010 };
  return { antes: { x: 60, ...base }, depois: { x: 546, ...base } };
}
