"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { core, exigirPapel } from "@/lib/dados";
import { clienteServico } from "@/lib/servico";

function voltarCom(caminho: string, erro?: string, ok?: string): never {
  if (erro) redirect(`${caminho}?erro=${encodeURIComponent(erro)}`);
  redirect(ok ? `${caminho}?ok=${encodeURIComponent(ok)}` : caminho);
}

/** Volta para a página de onde o formulário veio (só dentro do admin). */
function destino(form: FormData, padrao: string): string {
  const v = String(form.get("voltar") ?? "");
  return /^\/admin\/[a-z0-9/-]*$/i.test(v) ? v : padrao;
}

export async function definirTipoConta(form: FormData) {
  await exigirPapel("admin");
  const usuario = String(form.get("usuario"));
  const { error } = await (await core()).rpc("definir_tipo_conta", {
    p_usuario: usuario,
    p_tipo: String(form.get("tipo") ?? ""),
    p_registro: String(form.get("registro") ?? "") || null,
    p_uf: String(form.get("uf") ?? "") || null,
    p_motivo: String(form.get("motivo") ?? "") || null,
  });
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/profissionais");
  voltarCom(destino(form, "/admin/usuarios"), error?.message, "Tipo de conta salvo.");
}

export async function encerrarAvaliador(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("encerrar_vinculo_avaliador", {
    p_aluno: String(form.get("aluno")),
    p_profissional: String(form.get("profissional")),
  });
  revalidatePath("/admin/usuarios");
  voltarCom(destino(form, "/admin/usuarios"), error?.message, "Avaliador removido.");
}

export async function ativarAssinatura(form: FormData) {
  await exigirPapel("admin");
  const [plano, periodicidade] = form.get("opcao")
    ? String(form.get("opcao")).split(":")
    : [String(form.get("plano")), String(form.get("periodicidade"))];
  const { error } = await (await core()).rpc("ativar_assinatura_manual", {
    p_usuario: String(form.get("usuario")),
    p_plano_codigo: plano,
    p_periodicidade: periodicidade,
    p_observacao: String(form.get("observacao") ?? "") || null,
  });
  revalidatePath("/admin/usuarios");
  voltarCom(destino(form, "/admin/usuarios"), error?.message, "Plano ativado.");
}

export async function cancelarAssinatura(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("cancelar_assinatura", {
    p_assinatura: String(form.get("assinatura")),
    p_motivo: String(form.get("motivo") ?? "") || null,
  });
  revalidatePath("/admin/usuarios");
  voltarCom(destino(form, "/admin/usuarios"), error?.message, "Plano cancelado.");
}

export async function definirPapel(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("definir_papel", {
    p_usuario: String(form.get("usuario")),
    p_papel: String(form.get("papel")),
  });
  revalidatePath("/admin/usuarios");
  voltarCom("/admin/usuarios", error?.message);
}

export async function vincularAluno(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("vincular_aluno", {
    p_aluno: String(form.get("aluno")),
    p_profissional: String(form.get("profissional")),
  });
  revalidatePath("/admin/usuarios");
  voltarCom(destino(form, "/admin/usuarios"), error?.message, "Profissional vinculado.");
}

export async function liberarAcessoProfissional(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("liberar_acesso_profissional", {
    p_usuario: String(form.get("usuario")),
    p_motivo: String(form.get("motivo") ?? ""),
  });
  revalidatePath("/admin/usuarios");
  revalidatePath("/admin/profissionais");
  voltarCom("/admin/usuarios", error?.message);
}

export async function definirStatusCref(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("definir_status_cref", {
    p_profissional: String(form.get("profissional")),
    p_status: String(form.get("status")),
  });
  revalidatePath("/admin/profissionais");
  voltarCom(destino(form, "/admin/profissionais"), error?.message, "Status do registro salvo.");
}

export async function salvarLimiteAlunos(form: FormData) {
  await exigirPapel("admin");
  const limite = Number(form.get("limite"));
  if (!Number.isInteger(limite) || limite < 1) voltarCom("/admin/profissionais", "Limite inválido");
  const { error } = await (await core())
    .from("profissional")
    .update({ limite_alunos: limite })
    .eq("usuario_id", String(form.get("profissional")));
  revalidatePath("/admin/profissionais");
  voltarCom(destino(form, "/admin/profissionais"), error?.message, "Limite de alunos salvo.");
}

function reaisParaCentavos(valor: FormDataEntryValue | null): number | null {
  const texto = String(valor ?? "").trim().replace(/\./g, "").replace(",", ".");
  if (!texto) return null;
  const n = Math.round(Number(texto) * 100);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function salvarPlano(form: FormData) {
  await exigirPapel("admin");
  const desconto = Number(String(form.get("desconto") ?? "0").replace(",", "."));
  const { error } = await (await core())
    .from("plano")
    .update({
      nome: String(form.get("nome")),
      descricao: String(form.get("descricao")),
      preco_avulso_centavos: reaisParaCentavos(form.get("avulso")),
      preco_mensal_centavos: reaisParaCentavos(form.get("mensal")),
      preco_anual_mensal_centavos: reaisParaCentavos(form.get("anual")),
      desconto_membro_pct: Number.isFinite(desconto) ? desconto : 0,
      ativo: form.get("ativo") === "on",
    })
    .eq("id", String(form.get("id")));
  revalidatePath("/admin/planos");
  revalidatePath("/");
  voltarCom("/admin/planos", error?.message);
}

export async function definirResponsavelTecnico(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("definir_responsavel_tecnico", {
    p_profissional: String(form.get("profissional")),
    p_valor: form.get("valor") === "true",
  });
  revalidatePath("/admin/profissionais");
  voltarCom(destino(form, "/admin/profissionais"), error?.message, "Responsável técnico atualizado.");
}

/** Código de uso único para a pessoa criar outra senha. Ninguém vê a senha, nem o admin. */
export async function gerarLinkSenha(usuario: string): Promise<{ codigo: string } | { erro: string }> {
  await exigirPapel("admin");
  // Permissão e auditoria ficam no banco; só depois entra a chave de serviço.
  const { error } = await (await core()).rpc("autorizar_link_senha", { p_usuario: usuario });
  if (error) return { erro: error.message };
  const { admin } = clienteServico().auth;
  const { data: conta, error: eConta } = await admin.getUserById(usuario);
  if (eConta) return { erro: `Não foi possível ler a conta: ${eConta.message}` };
  if (!conta.user.email) return { erro: "Esta conta não tem e-mail cadastrado." };
  const { data, error: eLink } = await admin.generateLink({ type: "recovery", email: conta.user.email });
  if (eLink) return { erro: `Não foi possível gerar o link: ${eLink.message}` };
  return { codigo: data.properties.hashed_token };
}

export async function excluirContaSemMovimento(form: FormData) {
  await exigirPapel("admin");
  const usuario = String(form.get("usuario"));
  const pagina = destino(form, "/admin/usuarios");
  if (form.get("confirmo") !== "on") voltarCom(pagina, "Marque a confirmação: a exclusão não pode ser desfeita.");
  const { error } = await (await core()).rpc("excluir_conta_sem_movimento", { p_usuario: usuario });
  if (error) voltarCom(pagina, error.message);

  // O cadastro já saiu do banco; falta a foto de perfil, que fica no storage.
  const avatares = clienteServico().storage.from("avatares");
  const { data: fotos, error: eLista } = await avatares.list(usuario);
  const { error: eFoto } = fotos?.length ? await avatares.remove(fotos.map((f) => `${usuario}/${f.name}`)) : { error: null };
  revalidatePath("/admin/usuarios");
  const falha = eLista ?? eFoto;
  if (falha) voltarCom("/admin/usuarios", `Conta excluída, mas a foto de perfil não foi apagada: ${falha.message}`);
  voltarCom("/admin/usuarios", undefined, "Conta excluída. A pessoa já pode se cadastrar de novo com o mesmo e-mail.");
}
