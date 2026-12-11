/** Consolidação de tentativas e medidas repetidas. */

export type RegraResultado = "melhor_maior" | "melhor_menor" | "media" | "mediana" | "unica";

export function mediana(valores: readonly number[]): number {
  if (valores.length === 0) throw new RangeError("Sem valores");
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio]! : (v[meio - 1]! + v[meio]!) / 2;
}

export function media(valores: readonly number[]): number {
  if (valores.length === 0) throw new RangeError("Sem valores");
  return valores.reduce((s, x) => s + x, 0) / valores.length;
}

export function consolidar(valores: readonly number[], regra: RegraResultado): number {
  if (valores.length === 0) throw new RangeError("Sem valores");
  switch (regra) {
    case "melhor_maior": return Math.max(...valores);
    case "melhor_menor": return Math.min(...valores);
    case "media": return media(valores);
    case "mediana": return mediana(valores);
    case "unica": return valores[valores.length - 1]!;
  }
}

/** Diferença máxima aceitável entre medidas de uma mesma dobra (mm). */
export const TOLERANCIA_DOBRA_MM = 2;

export interface DobraConsolidada {
  valor: number;
  amplitude: number;
  alerta: boolean;
}

/**
 * Três medidas por ponto; o app usa a mediana e avisa quando a diferença
 * entre as medidas passa de 2 mm.
 */
export function consolidarDobra(medidas: readonly number[]): DobraConsolidada {
  if (medidas.length === 0) throw new RangeError("Informe ao menos uma medida");
  const amplitude = Math.max(...medidas) - Math.min(...medidas);
  return {
    valor: mediana(medidas),
    amplitude,
    alerta: amplitude > TOLERANCIA_DOBRA_MM + 1e-9,
  };
}

export interface FaixaValida {
  min: number;
  max: number;
}

export type Validacao = { ok: true } | { ok: false; precisaConfirmar: true; mensagem: string };

/** Valores fora da faixa fisiológica só são aceitos com confirmação explícita. */
export function validarFaixa(valor: number, faixa: FaixaValida, rotulo: string, unidade: string): Validacao {
  if (!Number.isFinite(valor)) {
    return { ok: false, precisaConfirmar: true, mensagem: `${rotulo}: valor inválido` };
  }
  if (valor < faixa.min || valor > faixa.max) {
    return {
      ok: false,
      precisaConfirmar: true,
      mensagem: `${rotulo}: ${valor} ${unidade} está fora da faixa esperada (${faixa.min} a ${faixa.max} ${unidade}). Confirme o valor.`,
    };
  }
  return { ok: true };
}
