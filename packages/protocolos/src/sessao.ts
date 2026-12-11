/** Regras da sessão guiada: ordem dos blocos e testes liberados. */

import { teste, type TesteCatalogo } from "./catalogo";
import type { SituacaoSeguranca } from "./seguranca";

/**
 * Testes de esforço alteram pressão e FC, então a ordem padrão é a dos blocos.
 * Devolve um aviso quando o profissional vai para um bloco anterior a um
 * bloco de esforço já feito (6 a 9), ou quando faz o bloco 9 antes de outro.
 */
export function avisoDeOrdem(blocosFeitos: readonly number[], proximoBloco: number): string | null {
  const esforcoFeito = blocosFeitos.filter((b) => b >= 7);
  if (esforcoFeito.length === 0) return null;
  const maior = Math.max(...esforcoFeito);
  if (proximoBloco >= maior) return null;
  if (proximoBloco <= 4) {
    return "Testes de esforço já foram feitos: sinais de repouso e medidas podem estar alterados. Prefira seguir a ordem dos blocos.";
  }
  return "Você está voltando para um bloco anterior a testes de esforço já feitos. Confira se o avaliado recuperou.";
}

export interface DisponibilidadeTeste {
  codigo: string;
  liberado: boolean;
  motivo: string | null;
}

/** Aplica as travas de segurança e a exigência de experiência a uma lista de testes. */
export function testesLiberados(
  codigos: readonly string[],
  seguranca: SituacaoSeguranca,
  temExperienciaDeTreino: boolean,
): DisponibilidadeTeste[] {
  return codigos.map((codigo) => {
    const t: TesteCatalogo = teste(codigo);
    if (t.maximo && seguranca.bloquearTestesMaximos) {
      return { codigo, liberado: false, motivo: seguranca.mensagem };
    }
    if (t.exigeExperiencia && !temExperienciaDeTreino) {
      return { codigo, liberado: false, motivo: "Exige experiência de treino registrada na anamnese." };
    }
    return { codigo, liberado: true, motivo: null };
  });
}
