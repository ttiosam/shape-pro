/** Regras puras compartilhadas entre telas e testes. */

export const IDADE_MINIMA = 18;

/** Idade completa em anos na data de referência (padrão: hoje). */
export function idadeEmAnos(nascimento: string | Date, referencia: Date = new Date()): number {
  const n = typeof nascimento === "string" ? new Date(`${nascimento}T00:00:00`) : nascimento;
  if (Number.isNaN(n.getTime())) throw new Error("Data de nascimento inválida");
  let idade = referencia.getFullYear() - n.getFullYear();
  const mes = referencia.getMonth() - n.getMonth();
  if (mes < 0 || (mes === 0 && referencia.getDate() < n.getDate())) idade--;
  return idade;
}

export function podeSeCadastrar(nascimento: string, referencia?: Date): boolean {
  return idadeEmAnos(nascimento, referencia) >= IDADE_MINIMA;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarCentavos(centavos: number | null | undefined): string {
  if (centavos == null) return "—";
  return brl.format(centavos / 100);
}

/** Economia anual do compromisso anual frente ao mensal, em centavos. */
export function economiaAnual(mensal: number, anualMensal: number): number {
  return Math.max(0, (mensal - anualMensal) * 12);
}

/** CREF no formato 000000-G ou 000000-P. */
export function crefValido(cref: string): boolean {
  return /^[0-9]{1,6}-[GP]$/.test(cref.trim().toUpperCase());
}

export const NOMES_PAPEL: Record<string, string> = {
  cliente: "Cliente",
  profissional: "Profissional de Educação Física",
  nutricionista: "Nutricionista parceiro",
  medico: "Médico parceiro",
  atendente: "Atendente da loja",
  admin: "Administrador SHAPE",
};
