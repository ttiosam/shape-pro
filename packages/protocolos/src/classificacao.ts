/**
 * Classificação por tabelas normativas importadas pelo admin.
 * Nenhuma tabela é inventada: sem tabela aprovada, o valor aparece sem
 * classificação.
 */

import type { Sexo } from "./formulas";

export interface FaixaNormativa {
  sexo: Sexo | "ambos";
  idadeMin: number;
  idadeMax: number;
  /** Limite inferior inclusivo e superior exclusivo; null = aberto. */
  de: number | null;
  ate: number | null;
  rotulo: string;
}

export interface TabelaNormativa {
  codigo: string;
  indicador: string;
  fonte: string;
  aprovadaPor: string | null;
  faixas: FaixaNormativa[];
}

export function classificar(
  valor: number,
  tabela: TabelaNormativa | null | undefined,
  sexo: Sexo,
  idade: number,
): { rotulo: string; fonte: string } | null {
  if (!tabela || !tabela.aprovadaPor) return null;
  const faixa = tabela.faixas.find(
    (f) =>
      (f.sexo === "ambos" || f.sexo === sexo) &&
      idade >= f.idadeMin &&
      idade <= f.idadeMax &&
      (f.de == null || valor >= f.de) &&
      (f.ate == null || valor < f.ate),
  );
  return faixa ? { rotulo: faixa.rotulo, fonte: tabela.fonte } : null;
}
