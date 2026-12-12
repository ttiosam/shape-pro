import "server-only";
import { saude } from "./dados";
import { supabaseServidor } from "./supabase/server";
import { montarResumo, montarSeries, type AvaliacaoParaResumo, type CatalogoResumo, type PontoSerie, type Resumo, type Serie } from "./resumo";

/** Resumo de uma avaliação que o usuário logado pode ler (titular ou profissional responsável). */
export async function carregarResumo(avaliacaoId: string): Promise<{ resumo: Resumo; avaliacao: AvaliacaoParaResumo & { id: string; aluno_id: string; status: string } } | null> {
  const db = await saude();
  const [{ data: av, error }, { data: cat }] = await Promise.all([
    db.rpc("ler_avaliacao", { p_avaliacao: avaliacaoId }),
    db.rpc("catalogo_resumo"),
  ]);
  if (error || !av) return null;
  const avaliacao = av as AvaliacaoParaResumo & { id: string; aluno_id: string; status: string };
  return { resumo: montarResumo(avaliacao, cat as CatalogoResumo), avaliacao };
}

/** Resumo pelo link compartilhado (sem login). */
export async function carregarCompartilhado(token: string): Promise<{ resumo: Resumo; expiraEm: string } | null> {
  const db = (await supabaseServidor()).schema("saude");
  const { data, error } = await db.rpc("ler_compartilhado", { p_token: token });
  if (error || !data) return null;
  const d = data as AvaliacaoParaResumo & { catalogo: CatalogoResumo; expira_em: string };
  return { resumo: montarResumo(d, d.catalogo), expiraEm: d.expira_em };
}

export interface FotoComUrl {
  avaliacao_id: string;
  data: string;
  vista: string;
  url: string;
}

/** Séries de evolução e fotos (com URL temporária) de um aluno. */
export async function carregarEvolucao(alunoId?: string): Promise<{ series: Serie[]; fotos: FotoComUrl[] }> {
  const db = await saude();
  const param = alunoId ? { p_aluno: alunoId } : {};
  const [{ data: pontos }, { data: fotos }, { data: protocolos }] = await Promise.all([
    db.rpc("serie_evolucao", param),
    db.rpc("fotos_do_aluno", param),
    db.from("protocolo_composicao").select("codigo, nome"),
  ]);
  const nomes = Object.fromEntries(((protocolos ?? []) as { codigo: string; nome: string }[]).map((p) => [p.codigo, p.nome]));
  const series = montarSeries((pontos ?? []) as PontoSerie[], nomes);

  const lista = (fotos ?? []) as { avaliacao_id: string; data: string; vista: string; path: string }[];
  let comUrl: FotoComUrl[] = [];
  if (lista.length) {
    const { data: urls } = await (await supabaseServidor()).storage.from("saude").createSignedUrls(
      lista.map((f) => f.path),
      900,
    );
    const porPath = new Map((urls ?? []).filter((u) => u.signedUrl && u.path).map((u) => [u.path as string, u.signedUrl]));
    comUrl = lista.filter((f) => porPath.has(f.path)).map((f) => ({ avaliacao_id: f.avaliacao_id, data: f.data, vista: f.vista, url: porPath.get(f.path)! }));
  }
  return { series, fotos: comUrl };
}
