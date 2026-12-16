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

export const CONSELHOS = {
  CREF: "CREF (educação física)",
  CRM: "CRM (medicina)",
  CREFITO: "CREFITO (fisioterapia)",
  CRN: "CRN (nutrição)",
} as const;
export type Conselho = keyof typeof CONSELHOS;

/** Número do registro no formato aceito por conselho (CREF 000000-G; demais só números, com sufixo opcional). */
export function registroValido(conselho: string, numero: string): boolean {
  const n = numero.trim().toUpperCase();
  if (conselho === "CREF") return crefValido(n);
  if (conselho === "CRM" || conselho === "CREFITO" || conselho === "CRN") return /^[0-9]{1,7}(-[A-Z]{1,2})?$/.test(n);
  return false;
}

/**
 * Texto do registro para mostrar ao lado do nome. Assinaturas antigas guardam só
 * "000000-G/UF" (CREF); as novas já trazem o conselho ("CRM 123/CE") ou o texto
 * da liberação pelo administrador.
 */
export function textoRegistro(registro: string | null | undefined): string {
  if (!registro) return "";
  return /^[0-9]/.test(registro) ? `CREF ${registro}` : registro;
}

/** Cadastro de profissional (linha de core.profissional) em texto. */
export function registroDoCadastro(p: { conselho?: string | null; cref: string | null; cref_uf: string | null }): string {
  const conselho = p.conselho ?? "CREF";
  if (conselho === "LIBERADO_ADMIN") return "Acesso liberado pelo administrador";
  return `${conselho} ${p.cref}/${p.cref_uf}`;
}

export const NOMES_PAPEL: Record<string, string> = {
  cliente: "Cliente",
  profissional: "Profissional de Educação Física",
  nutricionista: "Nutricionista parceiro",
  medico: "Médico parceiro",
  atendente: "Atendente da loja",
  admin: "Administrador SHAPE",
};
