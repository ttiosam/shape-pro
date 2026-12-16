"use server";

import { revalidatePath } from "next/cache";
import type { Conversao, Sexo } from "@shape/protocolos";
import {
  calcularComposicaoVarios,
  calcularDerivadas,
  consolidarRespostas,
  entradaComposicao,
  respostasDoTeste,
  resultadosZonas,
  variaveisBase,
  VERSAO_MOTOR,
  type ProtocoloBanco,
  type Resposta,
  type ResultadoGravar,
  type TesteBanco,
} from "@/lib/avaliacao";
import { saude } from "@/lib/dados";
import { supabaseServidor } from "@/lib/supabase/server";

export type Retorno = { erro?: string; motivos?: string[] };

interface AvaliacaoLida {
  id: string;
  aluno_id: string;
  sexo: Sexo;
  idade: number;
  protocolos_composicao: string[];
  conversao_densidade: Conversao;
  meta_percentual_gordura: number | null;
  respostas: Parameters<typeof respostasDoTeste>[0];
}

async function contexto(avaliacaoId: string) {
  const db = await saude();
  const { data, error } = await db.rpc("ler_avaliacao", { p_avaliacao: avaliacaoId });
  if (error || !data) throw new Error(error?.message ?? "Avaliação não encontrada");
  return { db, avaliacao: data as AvaliacaoLida };
}

async function testeDoBanco(db: Awaited<ReturnType<typeof saude>>, codigo: string): Promise<TesteBanco | null> {
  const { data } = await db.from("protocolo_teste").select("*").eq("codigo", codigo).maybeSingle();
  return (data as TesteBanco | null) ?? null;
}

/** Valores consolidados de antropometria e dobras desta avaliação, já com as novas respostas do teste. */
async function valoresAtuais(
  db: Awaited<ReturnType<typeof saude>>,
  a: AvaliacaoLida,
  testeSalvo: string,
  novas: Resposta[],
) {
  const respostasDe = (codigo: string) => (codigo === testeSalvo ? novas : respostasDoTeste(a.respostas, codigo));
  const [antropo, dobras] = await Promise.all([testeDoBanco(db, "antropometria"), testeDoBanco(db, "dobras_cutaneas")]);
  return {
    antropometria: antropo ? consolidarRespostas(antropo.campos, respostasDe("antropometria")) : {},
    dobras: dobras ? consolidarRespostas(dobras.campos, respostasDe("dobras_cutaneas")) : {},
    respostasDobras: respostasDe("dobras_cutaneas"),
  };
}

async function resultadosComposicao(
  db: Awaited<ReturnType<typeof saude>>,
  a: AvaliacaoLida,
  valores: Awaited<ReturnType<typeof valoresAtuais>>,
): Promise<ResultadoGravar[]> {
  if (a.protocolos_composicao.length === 0) return [];
  const entrada = entradaComposicao({ sexo: a.sexo, idade: a.idade, ...valores });
  if (!entrada) return [];
  const { data } = await db.from("protocolo_composicao").select("*").in("codigo", a.protocolos_composicao).eq("ativo", true);
  const protocolos = (data ?? []) as ProtocoloBanco[];
  return calcularComposicaoVarios(protocolos, entrada, a.conversao_densidade, a.meta_percentual_gordura ? Number(a.meta_percentual_gordura) : null)
    .resultados;
}

export async function salvarTeste(avaliacaoId: string, testeCodigo: string, respostas: Resposta[]): Promise<Retorno> {
  try {
    const { db, avaliacao } = await contexto(avaliacaoId);
    const teste = await testeDoBanco(db, testeCodigo);
    if (!teste) return { erro: "Teste desconhecido" };
    const valores = await valoresAtuais(db, avaliacao, testeCodigo, respostas);
    const vars = {
      ...variaveisBase({ idade: avaliacao.idade, sexo: avaliacao.sexo, massa: valores.antropometria.massa, estatura: valores.antropometria.estatura }),
      ...consolidarRespostas(teste.campos, respostas),
    };
    let resultados = calcularDerivadas(teste.derivadas, vars);
    if (testeCodigo === "dobras_cutaneas") resultados = resultados.concat(await resultadosComposicao(db, avaliacao, valores));
    if (testeCodigo === "fc_maxima") {
      const repouso = respostasDoTeste(avaliacao.respostas, "sinais_repouso").filter((r) => r.campo === "fc_repouso");
      const medida = respostas.find((r) => r.campo === "fc_max_medida");
      resultados = resultados.concat(
        resultadosZonas({
          fcRepouso: repouso.length ? repouso.reduce((s, r) => s + r.valor, 0) / repouso.length : undefined,
          fcMaxMedida: medida?.valor,
          idade: avaliacao.idade,
        }),
      );
    }

    const { error } = await db.rpc("salvar_teste", {
      p_avaliacao: avaliacaoId,
      p_teste: testeCodigo,
      p_respostas: respostas,
      p_resultados: resultados,
      p_motor_versao: VERSAO_MOTOR,
    });
    if (error) return { erro: error.message };

    // Massa/estatura mudaram: recalcula a composição já gravada.
    if (testeCodigo === "antropometria" && valores.respostasDobras.length && avaliacao.protocolos_composicao.length) {
      const comp = await resultadosComposicao(db, avaliacao, valores);
      await db.rpc("salvar_teste", {
        p_avaliacao: avaliacaoId,
        p_teste: "dobras_cutaneas",
        p_respostas: valores.respostasDobras,
        p_resultados: comp,
        p_motor_versao: VERSAO_MOTOR,
      });
    }
    const alertas = await db.rpc("atualizar_alertas", { p_avaliacao: avaliacaoId });
    revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
    return { motivos: (alertas.data as string[] | null) ?? [] };
  } catch (e) {
    return { erro: (e as Error).message };
  }
}

export async function salvarAnamnese(avaliacaoId: string, anamnese: Record<string, unknown>): Promise<Retorno> {
  const db = await saude();
  const { error } = await db.rpc("atualizar_avaliacao", { p_avaliacao: avaliacaoId, p_anamnese: anamnese });
  if (error) return { erro: error.message };
  const alertas = await db.rpc("atualizar_alertas", { p_avaliacao: avaliacaoId });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return { motivos: (alertas.data as string[] | null) ?? [] };
}

export async function salvarConfigComposicao(
  avaliacaoId: string,
  protocolos: string[],
  conversao: Conversao,
  meta: number | null,
): Promise<Retorno> {
  const db = await saude();
  const { error } = await db.rpc("atualizar_avaliacao", {
    p_avaliacao: avaliacaoId,
    p_protocolos: protocolos,
    p_conversao: conversao,
    p_meta_percentual_gordura: meta,
  });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return {};
}

export async function registrarLiberacao(
  avaliacaoId: string,
  dados: { data: string; medico: string; crm: string; documentoPath: string },
): Promise<Retorno> {
  const db = await saude();
  const { error } = await db.rpc("registrar_liberacao_medica", {
    p_avaliacao: avaliacaoId,
    p_data: dados.data,
    p_medico: dados.medico,
    p_crm: dados.crm,
    p_documento_path: dados.documentoPath,
  });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return {};
}

export async function interromperTeste(avaliacaoId: string, teste: string, motivo: string, observacao: string): Promise<Retorno> {
  const { error } = await (await saude()).rpc("registrar_interrupcao", {
    p_avaliacao: avaliacaoId,
    p_teste: teste,
    p_motivo: motivo,
    p_observacao: observacao || null,
  });
  return error ? { erro: error.message } : {};
}

export async function assinar(avaliacaoId: string): Promise<Retorno> {
  const { error } = await (await saude()).rpc("assinar_avaliacao", { p_avaliacao: avaliacaoId });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}

export async function corrigir(avaliacaoId: string, motivo: string): Promise<Retorno & { id?: string }> {
  const { data, error } = await (await saude()).rpc("corrigir_avaliacao", { p_avaliacao: avaliacaoId, p_motivo: motivo });
  return error ? { erro: error.message } : { id: data as string };
}

export async function salvarPostural(avaliacaoId: string, postural: Record<string, unknown>): Promise<Retorno> {
  const { error } = await (await saude()).rpc("salvar_postural", { p_avaliacao: avaliacaoId, p_postural: postural });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return {};
}

export async function registrarFoto(avaliacaoId: string, vista: string, path: string): Promise<Retorno & { id?: string }> {
  const { data, error } = await (await saude()).rpc("registrar_foto", { p_avaliacao: avaliacaoId, p_vista: vista, p_path: path });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return { id: data as string };
}

export async function removerFoto(avaliacaoId: string, fotoId: string): Promise<Retorno> {
  const db = await saude();
  const { data, error } = await db.rpc("remover_foto", { p_foto: fotoId });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  // O banco só devolve o caminho quando nenhuma outra versão usa a mesma foto.
  if (!data) return {};
  const { error: e2 } = await (await supabaseServidor()).storage.from("saude").remove([data as string]);
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return e2 ? { erro: `Registro removido, mas o arquivo não foi apagado: ${e2.message}` } : {};
}

export async function usarModelo(avaliacaoId: string, modeloId: string | null): Promise<Retorno> {
  const { error } = await (await saude()).rpc("usar_modelo_personalizado", { p_avaliacao: avaliacaoId, p_modelo: modeloId });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}

export async function salvarPersonalizado(avaliacaoId: string, respostas: Resposta[]): Promise<Retorno> {
  const { error } = await (await saude()).rpc("salvar_personalizado", { p_avaliacao: avaliacaoId, p_respostas: respostas });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}

export async function definirReavaliacao(avaliacaoId: string, dias: number): Promise<Retorno> {
  const { error } = await (await saude()).rpc("definir_reavaliacao", { p_avaliacao: avaliacaoId, p_dias: dias });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}

export async function registrarAnexo(avaliacaoId: string, tipo: string, nome: string, path: string): Promise<Retorno> {
  const { error } = await (await saude()).rpc("registrar_anexo", { p_avaliacao: avaliacaoId, p_tipo: tipo, p_nome: nome, p_path: path });
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return error ? { erro: error.message } : {};
}

export async function removerAnexo(avaliacaoId: string, anexoId: string): Promise<Retorno> {
  const { data, error } = await (await saude()).rpc("remover_anexo", { p_anexo: anexoId });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  if (!data) return {};
  const { error: e2 } = await (await supabaseServidor()).storage.from("saude").remove([data as string]);
  return e2 ? { erro: `Registro removido, mas o arquivo não foi apagado: ${e2.message}` } : {};
}

export async function urlAnexo(path: string): Promise<{ url?: string; erro?: string }> {
  const { data, error } = await (await supabaseServidor()).storage.from("saude").createSignedUrl(path, 300);
  return error ? { erro: error.message } : { url: data.signedUrl };
}

/** Etapa 1 do assistente: data e hora da avaliação e sexo usado pelas equações. Recalcula a composição. */
export async function salvarDadosBasicos(avaliacaoId: string, realizadaEm: string, sexo: Sexo): Promise<Retorno> {
  try {
    const db = await saude();
    const { error } = await db.rpc("atualizar_dados_basicos", { p_avaliacao: avaliacaoId, p_realizada_em: realizadaEm, p_sexo: sexo });
    if (error) return { erro: error.message };
    // Idade e sexo entram nas equações: grava de novo os resultados com os dados atuais.
    const { avaliacao } = await contexto(avaliacaoId);
    const dobras = respostasDoTeste(avaliacao.respostas, "dobras_cutaneas");
    if (dobras.length && avaliacao.protocolos_composicao.length) {
      const r = await salvarTeste(avaliacaoId, "dobras_cutaneas", dobras);
      if (r.erro) return r;
    }
    revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
    return {};
  } catch (e) {
    return { erro: (e as Error).message };
  }
}

/** Observações do profissional (saem no relatório). */
export async function salvarObservacoes(avaliacaoId: string, observacoes: string): Promise<Retorno> {
  const { error } = await (await saude()).rpc("atualizar_avaliacao", { p_avaliacao: avaliacaoId, p_observacoes: observacoes });
  if (error) return { erro: error.message };
  revalidatePath(`/pro/avaliacoes/${avaliacaoId}`);
  return {};
}
