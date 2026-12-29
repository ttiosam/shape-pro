"use server";

import { revalidatePath } from "next/cache";
import { exigirPapel, treinoCatalogo } from "@/lib/dados";
import { clienteServico } from "@/lib/servico";
import { GRUPOS } from "@/lib/treino";

export interface Animacao {
  animacao_path: string | null;
  animacao_capa_path: string | null;
  animacao_fonte: string | null;
}

/** Apaga do bucket os arquivos antigos que não são mais usados (melhor esforço). */
async function apagarAntigos(antes: (string | null)[], depois: (string | null)[]) {
  const sobra = antes.filter((p): p is string => !!p && !p.startsWith("/") && !depois.includes(p));
  if (sobra.length === 0) return;
  try {
    await clienteServico().storage.from("exercicios").remove(sobra);
  } catch {
    // arquivo órfão não atrapalha o app
  }
}

/** Define (ou remove, com caminhos nulos) a animação de um exercício da SHAPE. */
export async function definirAnimacao(exercicioId: string, a: Animacao): Promise<{ erro?: string }> {
  await exigirPapel("admin");
  const db = await treinoCatalogo();
  const { data: antes } = await db.from("exercicio").select("animacao_path, animacao_capa_path").eq("id", exercicioId).maybeSingle();
  const { data, error } = await db
    .from("exercicio")
    .update({
      animacao_path: a.animacao_path,
      animacao_capa_path: a.animacao_path ? a.animacao_capa_path : null,
      animacao_fonte: a.animacao_path ? a.animacao_fonte?.trim() || null : null,
    })
    .eq("id", exercicioId)
    .select("id");
  if (error) return { erro: error.message };
  if (!data?.length) return { erro: "Exercício não encontrado ou sem permissão." };
  if (antes) await apagarAntigos([antes.animacao_path, antes.animacao_capa_path], [a.animacao_path, a.animacao_capa_path]);
  revalidatePath("/admin/animacoes");
  return {};
}

/** Define (ou remove, com nulo) o modelo 3D animado (.glb) de um exercício da SHAPE. */
export async function definirModelo3D(exercicioId: string, path: string | null): Promise<{ erro?: string }> {
  await exigirPapel("admin");
  const db = await treinoCatalogo();
  const { data: antes } = await db.from("exercicio").select("modelo_3d_path").eq("id", exercicioId).maybeSingle();
  const { data, error } = await db.from("exercicio").update({ modelo_3d_path: path }).eq("id", exercicioId).select("id");
  if (error) return { erro: error.message };
  if (!data?.length) return { erro: "Exercício não encontrado ou sem permissão." };
  if (antes) await apagarAntigos([antes.modelo_3d_path], [path]);
  revalidatePath("/admin/animacoes");
  return {};
}

/** Cria um exercício novo da SHAPE já com a animação (arquivo do pacote sem par no catálogo). */
export async function criarComAnimacao(
  d: { nome: string; grupo: string; equipamento: string; nome_alternativo: string },
  a: Animacao,
): Promise<{ id?: string; erro?: string }> {
  await exigirPapel("admin");
  if (!GRUPOS[d.grupo]) return { erro: "Grupo inválido." };
  const db = await treinoCatalogo();
  const { data: id, error } = await db.rpc("criar_exercicio_shape", {
    p_nome: d.nome,
    p_grupo: d.grupo,
    p_equipamento: d.equipamento,
    p_musculos: [],
    p_nomes_alternativos: d.nome_alternativo ? [d.nome_alternativo] : [],
  });
  if (error) return { erro: error.message };
  const r = await definirAnimacao(id as string, a);
  return r.erro ? r : { id: id as string };
}
