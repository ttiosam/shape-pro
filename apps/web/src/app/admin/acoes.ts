"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { core, exigirPapel } from "@/lib/dados";

function voltarCom(caminho: string, erro?: string): never {
  redirect(erro ? `${caminho}?erro=${encodeURIComponent(erro)}` : caminho);
}

export async function ativarAssinatura(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("ativar_assinatura_manual", {
    p_usuario: String(form.get("usuario")),
    p_plano_codigo: String(form.get("plano")),
    p_periodicidade: String(form.get("periodicidade")),
    p_observacao: String(form.get("observacao") ?? "") || null,
  });
  revalidatePath("/admin/usuarios");
  voltarCom("/admin/usuarios", error?.message);
}

export async function cancelarAssinatura(form: FormData) {
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("cancelar_assinatura", {
    p_assinatura: String(form.get("assinatura")),
    p_motivo: String(form.get("motivo") ?? "") || null,
  });
  revalidatePath("/admin/usuarios");
  voltarCom("/admin/usuarios", error?.message);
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
  voltarCom("/admin/usuarios", error?.message);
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
  voltarCom("/admin/profissionais", error?.message);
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
  voltarCom("/admin/profissionais", error?.message);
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
  voltarCom("/admin/profissionais", error?.message);
}
