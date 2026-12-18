import "server-only";
import type { CampoTeste } from "@shape/protocolos";
import { saude } from "./dados";
import { supabaseServidor } from "./supabase/server";
import { compararAvaliacoes, VISTAS_FOTO, type AvaliacaoComparavel, type LinhaComparacao } from "./avaliacao-fisica";
import type { Ciclo, IndicadorMeta } from "./ciclo";

export interface ItemHistorico {
  id: string;
  realizada_em: string;
  versao: number;
  assinatura_nome: string | null;
}

export interface FotoComparada {
  vista: string;
  nome: string;
  antes?: string;
  depois?: string;
}

export interface LinhaDoTempo {
  vista: string;
  nome: string;
  fotos: { avaliacao_id: string; data: string; url: string }[];
}

export interface Comparacao {
  historico: ItemHistorico[];
  antes: ItemHistorico | null;
  depois: ItemHistorico | null;
  linhas: LinhaComparacao[];
  fotos: FotoComparada[];
  linhaDoTempo: LinhaDoTempo[];
}

type Lida = AvaliacaoComparavel & { fotos?: { vista: string; path: string }[] };

/** Catálogo mínimo para comparar: campos de antropometria e bioimpedância e nomes dos protocolos. */
export async function catalogoComparacao() {
  const db = await saude();
  const [testes, protocolos] = await Promise.all([
    db.from("protocolo_teste").select("codigo, campos").in("codigo", ["antropometria", "bioimpedancia"]),
    db.from("protocolo_composicao").select("codigo, nome"),
  ]);
  const campos = (c: string) => ((testes.data ?? []) as { codigo: string; campos: CampoTeste[] }[]).find((t) => t.codigo === c)?.campos ?? [];
  return {
    camposAntropometria: campos("antropometria"),
    camposBioimpedancia: campos("bioimpedancia"),
    nomesProtocolo: Object.fromEntries(((protocolos.data ?? []) as { codigo: string; nome: string }[]).map((p) => [p.codigo, p.nome])),
  };
}

/**
 * Compara duas avaliações assinadas de um aluno (sem ids: a penúltima com a
 * última). Sem alunoId, usa o usuário logado (o próprio aluno).
 */
export async function carregarComparacao(alunoId: string | undefined, deId?: string, paraId?: string): Promise<Comparacao> {
  const db = await saude();
  const { data } = await db.rpc("listar_avaliacoes", alunoId ? { p_aluno: alunoId } : {});
  const historico = ((data ?? []) as (ItemHistorico & { status: string })[])
    .filter((a) => a.status === "assinada")
    .map(({ id, realizada_em, versao, assinatura_nome }) => ({ id, realizada_em, versao, assinatura_nome }))
    .sort((x, y) => x.realizada_em.localeCompare(y.realizada_em));

  const vazio: Comparacao = { historico, antes: null, depois: null, linhas: [], fotos: [], linhaDoTempo: [] };
  if (historico.length === 0) return vazio;
  const achar = (id?: string) => historico.find((h) => h.id === id);
  let antes = achar(deId) ?? historico.at(-2) ?? null;
  let depois = achar(paraId) ?? historico.at(-1) ?? null;
  if (antes && depois && antes.realizada_em > depois.realizada_em) [antes, depois] = [depois, antes];

  const [cat, lidaA, lidaD, fotosR] = await Promise.all([
    catalogoComparacao(),
    antes && antes.id !== depois?.id ? db.rpc("ler_avaliacao", { p_avaliacao: antes.id }) : Promise.resolve({ data: null }),
    depois ? db.rpc("ler_avaliacao", { p_avaliacao: depois.id }) : Promise.resolve({ data: null }),
    db.rpc("fotos_do_aluno", alunoId ? { p_aluno: alunoId } : {}),
  ]);
  const a = lidaA.data as Lida | null;
  const d = lidaD.data as Lida | null;

  const linhas =
    a && d
      ? compararAvaliacoes({ antes: a, depois: d, ...cat })
      : [];

  // URLs temporárias das fotos (pasta privada).
  const todas = (fotosR.data ?? []) as { avaliacao_id: string; vista: string; path: string }[];
  const urls = new Map<string, string>();
  if (todas.length) {
    const { data: assinadas } = await (await supabaseServidor()).storage.from("saude").createSignedUrls(
      todas.map((f) => f.path),
      900,
    );
    for (const u of assinadas ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }
  const dataDe = new Map(historico.map((h) => [h.id, h.realizada_em]));
  const ultimaDaVista = (avaliacao: string | undefined, vista: string) => {
    const f = todas.filter((x) => x.avaliacao_id === avaliacao && x.vista === vista).at(-1);
    return f ? urls.get(f.path) : undefined;
  };
  const fotos = VISTAS_FOTO.map((v) => ({ vista: v.codigo, nome: v.nome, antes: ultimaDaVista(antes?.id, v.codigo), depois: ultimaDaVista(depois?.id, v.codigo) })).filter(
    (f) => f.antes || f.depois,
  );
  const linhaDoTempo = VISTAS_FOTO.map((v) => ({
    vista: v.codigo,
    nome: v.nome,
    fotos: historico
      .map((h) => ({ avaliacao_id: h.id, data: dataDe.get(h.id)!, url: ultimaDaVista(h.id, v.codigo) }))
      .filter((f): f is { avaliacao_id: string; data: string; url: string } => Boolean(f.url)),
  })).filter((l) => l.fotos.length > 0);

  return { historico, antes, depois, linhas, fotos, linhaDoTempo };
}

/** Indicadores medidos numa avaliação assinada (os mesmos da comparação), com o valor. */
export async function indicadoresDaAvaliacao(avaliacaoId: string): Promise<IndicadorMeta[]> {
  const db = await saude();
  const [cat, lida] = await Promise.all([catalogoComparacao(), db.rpc("ler_avaliacao", { p_avaliacao: avaliacaoId })]);
  const a = lida.data as Lida | null;
  if (!a) return [];
  return compararAvaliacoes({ antes: a, depois: a, ...cat })
    .filter((l) => l.depois != null && Number.isFinite(l.depois))
    .map((l) => ({ codigo: l.codigo, rotulo: l.rotulo, unidade: l.unidade, grupo: l.grupo, valor: Number(l.depois) }));
}

/**
 * Medidas mais recentes depois da avaliação que abriu o ciclo (em geral uma
 * avaliação online, autodeclarada), para mostrar o andamento das metas.
 */
export async function medidasDepoisDoCiclo(
  alunoId: string | undefined,
  ciclo: Ciclo,
): Promise<{ data: string; origem: string; valores: Record<string, number> } | null> {
  if (ciclo.metas.length === 0) return null;
  const db = await saude();
  const { data } = await db.rpc("listar_avaliacoes", alunoId ? { p_aluno: alunoId } : {});
  const depois = ((data ?? []) as { id: string; status: string; origem: string; realizada_em: string }[])
    .filter((x) => x.status === "assinada" && x.id !== ciclo.avaliacao.id && Date.parse(x.realizada_em) > Date.parse(ciclo.avaliacao.realizada_em))
    .sort((x, y) => Date.parse(y.realizada_em) - Date.parse(x.realizada_em))[0];
  if (!depois) return null;
  const ind = await indicadoresDaAvaliacao(depois.id);
  return { data: depois.realizada_em, origem: depois.origem, valores: Object.fromEntries(ind.map((i) => [i.codigo, i.valor])) };
}
