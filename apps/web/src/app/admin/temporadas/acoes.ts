"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { core, exigirPapel, loja } from "@/lib/dados";
import { doCampo, idYoutube, TAMANHO_UNICO } from "@/lib/temporadas";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const inteiro = (f: FormData, k: string) => {
  const v = texto(f, k);
  return /^\d+$/.test(v) ? Number(v) : null;
};

const bannerTipo = (f: FormData) => (f.get("banner_tipo") === "imagem" ? "imagem" : "video");

function voltar(id: string | null, erro?: { message: string } | string | null, ok?: string): never {
  const base = id ? `/admin/temporadas/${id}` : "/admin/temporadas";
  revalidatePath("/admin/temporadas");
  revalidatePath("/app");
  if (erro) redirect(`${base}?erro=${encodeURIComponent(typeof erro === "string" ? erro : erro.message)}`);
  redirect(ok ? `${base}?ok=${encodeURIComponent(ok)}` : base);
}

export async function criarTemporada(f: FormData) {
  await exigirPapel("admin");
  const db = await loja();
  if (texto(f, "fim") <= texto(f, "inicio")) voltar(null, "O fim precisa ser depois do início.");
  const { data: ultima } = await db.from("temporada").select("numero").order("numero", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await db
    .from("temporada")
    .insert({ numero: (ultima?.numero ?? 0) + 1, nome: texto(f, "nome"), inicio: texto(f, "inicio"), fim: texto(f, "fim"), missao_treinos: 36, missao_semanas: 10, banner_tipo: bannerTipo(f) })
    .select("id")
    .single();
  if (error) voltar(null, error);
  voltar(data!.id, null, "Temporada criada como rascunho. Preencha os blocos e publique quando estiver pronta.");
}

export async function salvarTemporada(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  if (texto(f, "fim") <= texto(f, "inicio")) voltar(id, "O fim precisa ser depois do início.");
  const { error } = await (await loja())
    .from("temporada")
    .update({ nome: texto(f, "nome"), chamada: texto(f, "chamada") || null, inicio: texto(f, "inicio"), fim: texto(f, "fim") })
    .eq("id", id);
  voltar(id, error, "Tema e datas salvos.");
}

export async function salvarBannerTipo(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const tipo = bannerTipo(f);
  const { error } = await (await loja()).from("temporada").update({ banner_tipo: tipo }).eq("id", id);
  voltar(id, error, tipo === "video" ? "O banner vai mostrar o vídeo." : "O banner vai mostrar a imagem.");
}

export async function salvarMissoes(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const { error } = await (await loja())
    .from("temporada")
    .update({ missao_treinos: inteiro(f, "missao_treinos"), missao_semanas: inteiro(f, "missao_semanas") })
    .eq("id", id);
  voltar(id, error, "Missões salvas.");
}

export async function salvarYoutube(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const link = texto(f, "link");
  const video = link ? idYoutube(link) : null;
  if (link && !video) voltar(id, "Não reconheci esse link do YouTube. Copie o endereço da página do vídeo.");
  const { error } = await (await loja())
    .from("temporada")
    .update(video ? { video_youtube: video, video_path: null } : { video_youtube: null })
    .eq("id", id);
  voltar(id, error, video ? "Vídeo do YouTube ligado à temporada." : "Link removido.");
}

const COLUNAS = { banner: "banner_path", trecho: "banner_video_path", capa: "capa_path", selo: "selo_path", video: "video_path", video_capa: "video_capa_path" } as const;

/** Grava (ou tira) o arquivo já enviado ao bucket. Devolve o erro, se houver. */
export async function definirArquivo(tipo: keyof typeof COLUNAS | "foto" | "conteudo", id: string, path: string | null): Promise<string | null> {
  await exigirPapel("admin");
  const db = await loja();
  const { error } =
    tipo === "foto"
      ? await db.from("produto_temporada").update({ foto_path: path }).eq("id", id)
      : tipo === "conteudo"
        ? await db.from("conteudo_temporada").update({ imagem_path: path }).eq("id", id)
        : await db
          .from("temporada")
          .update({ [COLUNAS[tipo]]: path, ...(tipo === "video" && path ? { video_youtube: null } : {}) })
          .eq("id", id);
  revalidatePath("/admin/temporadas");
  revalidatePath("/app");
  return error?.message ?? null;
}

export async function criarConteudo(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const db = await loja();
  const { data: ultimo } = await db.from("conteudo_temporada").select("ordem").eq("temporada_id", id).order("ordem", { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from("conteudo_temporada").insert({ temporada_id: id, titulo: texto(f, "titulo"), ordem: (ultimo?.ordem ?? 0) + 1 });
  voltar(id, error, "Conteúdo criado. Complete o texto e a imagem.");
}

export async function salvarConteudo(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const link = texto(f, "link_url");
  if (link && !link.startsWith("https://")) voltar(id, "O link precisa começar com https://");
  const { error } = await (await loja())
    .from("conteudo_temporada")
    .update({
      titulo: texto(f, "titulo"), texto: texto(f, "texto") || null, quando: doCampo(texto(f, "quando")), onde: texto(f, "onde") || null,
      link_url: link || null, link_texto: texto(f, "link_texto") || null, ordem: inteiro(f, "ordem") ?? 0,
    })
    .eq("id", texto(f, "conteudo"));
  voltar(id, error, "Conteúdo salvo.");
}

export async function excluirConteudo(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const { error } = await (await loja()).from("conteudo_temporada").delete().eq("id", texto(f, "conteudo"));
  voltar(id, error, "Conteúdo removido.");
}

export async function excluirProduto(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const { error } = await (await loja()).from("produto_temporada").delete().eq("id", texto(f, "produto"));
  voltar(id, error ? "Esse produto já tem reservas e não pode ser removido." : null, "Produto removido da temporada.");
}

export async function criarProduto(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const db = await loja();
  const { data, error } = await db.from("produto_temporada").insert({ temporada_id: id, nome: texto(f, "nome") }).select("id").single();
  if (error) voltar(id, error);
  const { error: e2 } = await db
    .from("produto_tamanho")
    .insert((f.get("tamanhos") === "sim" ? ["PP", "P", "M", "G", "GG"] : [TAMANHO_UNICO]).map((tamanho, i) => ({ produto_id: data!.id, tamanho, ordem: i + 1 })));
  if (e2) voltar(id, e2);
  const { data: planos } = await (await core()).from("plano").select("id, codigo").in("codigo", ["performance", "evolucao"]);
  const { error: e3 } = await db
    .from("acesso_antecipado")
    .insert((planos ?? []).map((p) => ({ produto_id: data!.id, plano_id: p.id, dias_antes: p.codigo === "performance" ? 7 : 4 })));
  voltar(id, e3, "Produto criado. Envie a foto e preencha preço, data e quantidade.");
}

export async function salvarProduto(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const produto = texto(f, "produto");
  const db = await loja();
  const preco = texto(f, "preco").replace(/\./g, "").replace(",", ".");
  const centavos = preco ? Math.round(Number(preco) * 100) : null;
  if (centavos !== null && !(centavos > 0)) voltar(id, "Preço inválido. Use o formato 99,90.");
  const { error } = await db
    .from("produto_temporada")
    .update({
      nome: texto(f, "nome"),
      descricao: texto(f, "descricao") || null,
      preco_centavos: centavos,
      limite_por_pessoa: inteiro(f, "limite") ?? 1,
      horas_reserva: inteiro(f, "horas") ?? 48,
    })
    .eq("id", produto);
  if (error) voltar(id, error);
  const tamanhos = f.getAll("tamanho").map(String);
  const quantidades = f.getAll("quantidade").map((q) => Number(q) || 0);
  const linhas = tamanhos.map((tamanho, i) => ({ produto_id: produto, tamanho, ordem: i + 1, quantidade: quantidades[i] ?? 0 }));
  const novo = texto(f, "novo_tamanho").toUpperCase();
  if (novo && !tamanhos.includes(novo)) linhas.push({ produto_id: produto, tamanho: novo, ordem: linhas.length + 1, quantidade: 0 });
  const { error: e2 } = await db.from("produto_tamanho").upsert(linhas);
  voltar(id, e2, "Produto salvo.");
}

export async function removerTamanho(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const { error } = await (await loja()).from("produto_tamanho").delete().eq("produto_id", texto(f, "produto")).eq("tamanho", texto(f, "remover"));
  voltar(id, error ? "Esse tamanho já tem pré-save ou reserva. Deixe a quantidade em 0." : null, "Tamanho removido.");
}

export async function salvarAcessos(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const produto = texto(f, "produto");
  const db = await loja();
  const { error } = await db
    .from("produto_temporada")
    .update({ abre_geral: doCampo(texto(f, "abre_geral")), unidades_antecipadas: inteiro(f, "unidades") })
    .eq("id", produto);
  if (error) voltar(id, error);
  const planos = f.getAll("plano").map(String);
  const { error: e2 } = await db
    .from("acesso_antecipado")
    .upsert(planos.map((plano_id) => ({ produto_id: produto, plano_id, dias_antes: inteiro(f, `dias_${plano_id}`) ?? 0 })));
  voltar(id, e2, "Datas de abertura salvas.");
}

export async function publicarTemporada(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const publicar = f.get("publicar") === "true";
  const { error } = await (await loja()).rpc("publicar_temporada", { p_temporada: id, p_publicar: publicar });
  voltar(id, error, publicar ? "Temporada no ar." : "Temporada fora do ar. Pré-saves e reservas continuam guardados.");
}

export async function excluirTemporada(f: FormData) {
  await exigirPapel("admin");
  const id = texto(f, "id");
  const { error } = await (await loja()).from("temporada").delete().eq("id", id).eq("status", "rascunho");
  if (error) voltar(id, "Esta temporada já tem reservas e não pode ser excluída.");
  voltar(null, null, "Rascunho excluído.");
}
