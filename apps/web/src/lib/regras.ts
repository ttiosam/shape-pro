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
  cliente: "Aluno",
  profissional: "Profissional",
  nutricionista: "Nutricionista parceiro",
  medico: "Médico parceiro",
  atendente: "Atendente da loja",
  admin: "Administrador SHAPE",
};

/**
 * Tipos de conta que o administrador escolhe numa pessoa (core.definir_tipo_conta).
 * Os quatro conselhos e a liberação sem registro viram papel "profissional".
 */
export const TIPOS_CONTA = {
  cliente: { nome: "Aluno", grupo: "aluno", descricao: "Usa o app, faz avaliações e treinos. Pode ter um plano e um profissional." },
  CREF: { nome: "Educador físico (CREF)", grupo: "profissional", descricao: "Avalia e prescreve treino. Único que pode ser o profissional principal do aluno." },
  CRM: { nome: "Médico (CRM)", grupo: "profissional", descricao: "Faz avaliação física dos alunos vinculados. Não prescreve treino." },
  CREFITO: { nome: "Fisioterapeuta (CREFITO)", grupo: "profissional", descricao: "Faz avaliação física dos alunos vinculados. Não prescreve treino." },
  CRN: { nome: "Nutricionista (CRN)", grupo: "profissional", descricao: "Faz avaliação física dos alunos vinculados. Não prescreve treino." },
  LIBERADO_ADMIN: { nome: "Profissional sem registro", grupo: "profissional", descricao: "Liberação manual (ex.: fisiologista da loja). Avalia, mas não prescreve treino. Exige motivo." },
  nutricionista: { nome: "Nutricionista parceiro", grupo: "equipe", descricao: "Vê só os dados que o aluno decidir compartilhar, na área de nutrição." },
  atendente: { nome: "Atendente da loja", grupo: "equipe", descricao: "Usa o caixa da loja." },
  admin: { nome: "Administrador", grupo: "equipe", descricao: "Acesso total ao modo administrador." },
} as const;
export type TipoConta = keyof typeof TIPOS_CONTA;

/** Tipo de conta atual de uma pessoa a partir do papel e do cadastro de profissional. */
export function tipoDaConta(papel: string, prof?: { conselho?: string | null } | null): TipoConta | null {
  if (papel === "profissional") {
    const c = prof?.conselho ?? "CREF";
    return c in TIPOS_CONTA ? (c as TipoConta) : "CREF";
  }
  return papel in TIPOS_CONTA ? (papel as TipoConta) : null;
}

/** Opções de ativação manual: cada plano com cada periodicidade que tem preço. */
export function opcoesAtivacao(planos: {
  codigo: string;
  nome: string;
  preco_avulso_centavos: number | null;
  preco_mensal_centavos: number | null;
  preco_anual_mensal_centavos: number | null;
  dias_acesso_avulso?: number | null;
}[]): { valor: string; plano: string; periodicidade: "avulsa" | "mensal" | "anual"; rotulo: string; centavos: number }[] {
  const r: ReturnType<typeof opcoesAtivacao> = [];
  for (const p of planos) {
    if (p.preco_avulso_centavos != null)
      r.push({ valor: `${p.codigo}:avulsa`, plano: p.codigo, periodicidade: "avulsa", rotulo: `${p.nome} (${p.dias_acesso_avulso ?? 30} dias)`, centavos: p.preco_avulso_centavos });
    if (p.preco_mensal_centavos != null)
      r.push({ valor: `${p.codigo}:mensal`, plano: p.codigo, periodicidade: "mensal", rotulo: `${p.nome} mensal`, centavos: p.preco_mensal_centavos });
    if (p.preco_anual_mensal_centavos != null)
      r.push({ valor: `${p.codigo}:anual`, plano: p.codigo, periodicidade: "anual", rotulo: `${p.nome} anual`, centavos: p.preco_anual_mensal_centavos });
  }
  return r;
}
