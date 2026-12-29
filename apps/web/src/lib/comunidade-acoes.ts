"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { BUCKET_COMUNIDADE } from "@/lib/antes-depois";
import { clienteServico } from "@/lib/servico";
import { supabaseServidor } from "@/lib/supabase/server";

function voltar(form: FormData, q?: string): never {
  const para = String(form.get("voltar") ?? "/app/comunidade");
  const seguro = para.startsWith("/app") ? para : "/app/comunidade";
  const [caminho, hash] = seguro.split("#");
  redirect(`${caminho}${q ? `${caminho!.includes("?") ? "&" : "?"}${q}` : ""}${hash ? `#${hash}` : ""}`);
}

const erro = (form: FormData, msg: string) => voltar(form, `erro=${encodeURIComponent(msg)}`);

export async function postar(form: FormData) {
  const texto = String(form.get("texto") ?? "").trim().slice(0, 1000);
  const comunidade = String(form.get("comunidade") ?? "") || null;
  if (!texto) erro(form, "Escreva alguma coisa antes de postar.");
  await usuarioAtual();
  const { error } = await (await engajamento()).from("post").insert({ texto, comunidade_id: comunidade });
  if (error) erro(form, error.message.includes("row-level") ? "Entre na comunidade para postar nela." : error.message);
  revalidatePath("/app/comunidade", "layout");
  voltar(form);
}

/** Publica a imagem já enviada ao storage. Devolve a mensagem de erro, ou null. */
export async function publicarAntesDepois(comunidade: string, imagem: string, autorizo: boolean, texto: string): Promise<string | null> {
  await usuarioAtual();
  const { error } = await (await engajamento()).rpc("publicar_antes_depois", {
    p_comunidade: comunidade,
    p_imagem: imagem,
    p_autorizo: autorizo,
    p_texto: texto,
  });
  if (error) return error.message;
  revalidatePath("/app/comunidade", "layout");
  return null;
}

/** Resultado de quem não tem conta no app. O banco confere se é o admin. */
export async function publicarResultadoCliente(comunidade: string, imagem: string, cliente: string, autorizado: boolean, texto: string): Promise<string | null> {
  await usuarioAtual();
  const { error } = await (await engajamento()).rpc("publicar_resultado_cliente", {
    p_comunidade: comunidade,
    p_imagem: imagem,
    p_cliente: cliente,
    p_autorizado: autorizado,
    p_texto: texto,
  });
  if (error) return error.message;
  revalidatePath("/app/comunidade", "layout");
  return null;
}

export async function alternarForca(form: FormData) {
  const post = String(form.get("post"));
  const eu = await usuarioAtual();
  const eng = await engajamento();
  if (form.get("reagi") === "1") {
    await eng.from("reacao").delete().eq("post_id", post).eq("usuario_id", eu.id);
  } else {
    await eng.from("reacao").insert({ post_id: post });
  }
  revalidatePath("/app", "layout");
  voltar(form);
}

export async function comentar(form: FormData) {
  const post = String(form.get("post"));
  const texto = String(form.get("texto") ?? "").trim().slice(0, 500);
  if (!texto) voltar(form);
  await usuarioAtual();
  const { error } = await (await engajamento()).from("comentario").insert({ post_id: post, texto });
  if (error) erro(form, "Não foi possível comentar aqui.");
  revalidatePath(`/app/comunidade/post/${post}`);
  voltar(form);
}

export async function denunciar(form: FormData) {
  const post = String(form.get("post") ?? "") || null;
  const comentario = String(form.get("comentario") ?? "") || null;
  const motivo = String(form.get("motivo") ?? "outro");
  await usuarioAtual();
  const { error } = await (await engajamento())
    .from("denuncia")
    .insert({ post_id: post, comentario_id: comentario, motivo, detalhe: String(form.get("detalhe") ?? "").slice(0, 300) || null });
  if (error && !error.message.includes("duplicate")) erro(form, "Não foi possível enviar a denúncia.");
  voltar(form, "ok=" + encodeURIComponent("Denúncia enviada. A equipe vai analisar."));
}

export async function apagarPost(form: FormData) {
  const eu = await usuarioAtual();
  // O banco só apaga se a pessoa é a autora, modera a comunidade ou é admin.
  const { data } = await (await engajamento()).from("post").delete().eq("id", String(form.get("post"))).select("*").maybeSingle();
  if (!data) erro(form, "Não foi possível apagar este post.");
  if (data?.imagem_path) {
    // Moderador não tem acesso à pasta de outra pessoa: o servidor apaga o arquivo.
    // O post já saiu, e com ele o acesso à imagem; uma falha aqui não volta atrás.
    try {
      const cliente = data.autor_id === eu.id ? await supabaseServidor() : clienteServico();
      const { error } = await cliente.storage.from(BUCKET_COMUNIDADE).remove([data.imagem_path]);
      if (error) throw error;
    } catch (e) {
      console.error("Imagem do post não foi apagada do storage", e);
    }
  }
  revalidatePath("/app", "layout");
  voltar(form);
}

export async function apagarComentario(form: FormData) {
  await usuarioAtual();
  await (await engajamento()).from("comentario").delete().eq("id", String(form.get("comentario")));
  revalidatePath("/app/comunidade", "layout");
  voltar(form);
}

export async function entrarComunidade(form: FormData) {
  await usuarioAtual();
  const { data, error } = await (await engajamento()).rpc("entrar_comunidade", { p_comunidade: String(form.get("comunidade")) });
  if (error) erro(form, error.message);
  revalidatePath("/app/comunidade", "layout");
  voltar(form, data === "pendente" ? "ok=" + encodeURIComponent("Pedido enviado. Um moderador vai aprovar sua entrada.") : undefined);
}

export async function sairComunidade(form: FormData) {
  const eu = await usuarioAtual();
  await (await engajamento()).from("membro_comunidade").delete().eq("comunidade_id", String(form.get("comunidade"))).eq("usuario_id", eu.id);
  revalidatePath("/app/comunidade", "layout");
  voltar(form);
}

export async function publicarConquista(form: FormData) {
  await usuarioAtual();
  const { error } = await (await engajamento()).rpc("publicar_conquista", {
    p_chave: String(form.get("chave")),
    p_texto: String(form.get("texto") ?? "").trim() || null,
  });
  if (error) erro(form, error.message);
  revalidatePath("/app", "layout");
  voltar(form, "ok=" + encodeURIComponent("Conquista publicada no feed!"));
}

export async function salvarConfigSocial(form: FormData) {
  const eu = await usuarioAtual();
  const { error } = await (await engajamento())
    .from("config_social")
    .upsert({ usuario_id: eu.id, postar_conquistas: form.get("postar_conquistas") === "on", atualizado_em: new Date().toISOString() });
  if (error) erro(form, error.message);
  voltar(form, "ok=" + encodeURIComponent("Preferência salva."));
}
