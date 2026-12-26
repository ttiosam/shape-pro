/** Recuperação de acesso: regras puras usadas nas telas de entrar, nova senha e admin. */

export const SENHA_MINIMA = 10;

/** Converte "(85) 90000-0000" em "+5585900000000". */
export function normalizarTelefone(bruto: string): string | null {
  const digitos = bruto.replace(/\D/g, "");
  const nacional = digitos.startsWith("55") && digitos.length >= 12 ? digitos.slice(2) : digitos;
  if (nacional.length < 10 || nacional.length > 11) return null;
  return `+55${nacional}`;
}

/**
 * Link para a pessoa criar outra senha. O código vai depois do "#": o navegador
 * não o envia ao servidor, então ele não fica em logs, e a prévia do WhatsApp
 * não gasta o link (que só vale uma vez).
 */
export function linkNovaSenha(origem: string, codigo: string): string {
  return `${origem}/nova-senha#codigo=${encodeURIComponent(codigo)}`;
}

export function codigoDoLink(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, "")).get("codigo") || null;
}

/** Abre a conversa com a pessoa; sem celular válido, o WhatsApp pergunta para quem enviar. */
export function linkWhatsApp(telefone: string | null, texto: string): string {
  const numero = telefone ? normalizarTelefone(telefone) : null;
  return `https://wa.me/${numero ? numero.slice(1) : ""}?text=${encodeURIComponent(texto)}`;
}

/** Erros do Supabase Auth ao salvar a senha, em português. */
export function erroNovaSenha(erro: { code?: string; message: string }): string {
  if (erro.code === "same_password") return "Escolha uma senha diferente da anterior.";
  if (erro.code === "weak_password") return `Senha fraca. Use pelo menos ${SENHA_MINIMA} caracteres, com letras e números.`;
  return "Não foi possível salvar a senha. Tente de novo.";
}
