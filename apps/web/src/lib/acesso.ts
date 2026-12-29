/** Recuperação de acesso: regras puras usadas nas telas de entrar, nova senha e admin. */

export const SENHA_MINIMA = 10;
const SENHA_FRACA = `Senha fraca. Use pelo menos ${SENHA_MINIMA} caracteres, com letras e números.`;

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
  if (erro.code === "weak_password") return SENHA_FRACA;
  return "Não foi possível salvar a senha. Tente de novo.";
}

/** Erros do cadastro (Supabase Auth e regras do banco), em português. */
export function erroCadastro(erro: { code?: string; message: string }): string {
  const { code, message } = erro;
  if (/MENOR_DE_IDADE|maiores de 18/i.test(message)) return "O cadastro é permitido apenas para maiores de 18 anos.";
  if (/ACEITE_PENDENTE|Aceite obrigatório/i.test(message)) return "Aceite os termos e o consentimento de dados de saúde para continuar.";
  if (code === "user_already_exists" || code === "email_exists" || /already registered/i.test(message))
    return "Este e-mail já tem cadastro. Tente entrar ou use Esqueci a senha.";
  if (code === "over_email_send_rate_limit" || code === "email_address_not_authorized" || /email rate limit|sending confirmation|not authorized/i.test(message))
    return "Não conseguimos enviar o e-mail de confirmação agora. Tente de novo mais tarde ou fale com a loja.";
  if (code === "over_request_rate_limit") return "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
  if (code === "email_address_invalid" || code === "validation_failed") return "Confira o e-mail informado.";
  if (code === "weak_password") return SENHA_FRACA;
  if (/Database error/i.test(message)) return "Não foi possível criar a conta. Confira a data de nascimento e os aceites.";
  return "Não foi possível criar a conta. Tente de novo ou fale com a loja.";
}
