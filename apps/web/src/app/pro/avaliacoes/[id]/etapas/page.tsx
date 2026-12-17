import { redirect } from "next/navigation";
import { saude } from "@/lib/dados";
import type { ProtocoloBanco, TesteBanco } from "@/lib/avaliacao";
import { ordenarProtocolosDobras } from "@/lib/avaliacao-fisica";
import type { AvaliacaoSessao } from "../Sessao";
import { Assistente, type Identificacao } from "./Assistente";

export const dynamic = "force-dynamic";

/** Avaliação Física em 7 etapas (assistente para celular e tablet). */
export default async function PaginaEtapas({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ etapa?: string }>;
}) {
  const { id } = await params;
  const { etapa } = await searchParams;
  const db = await saude();
  const [{ data, error }, ident] = await Promise.all([
    db.rpc("ler_avaliacao", { p_avaliacao: id }),
    db.rpc("identificacao_avaliacao", { p_avaliacao: id }),
  ]);
  if (error || !data) redirect("/pro/avaliacao-fisica?erro=avaliacao");
  const avaliacao = data as AvaliacaoSessao & { realizada_em: string; observacoes: string | null };

  const [testes, protocolos, catalogoDobras, anteriores] = await Promise.all([
    db.from("protocolo_teste").select("*").in("codigo", ["antropometria", "dobras_cutaneas", "bioimpedancia"]).eq("ativo", true),
    db.from("protocolo_composicao").select("*").eq("ativo", true).order("nome"),
    // Todos os de dobras, aprovados ou não: os que aguardam o RT aparecem desabilitados na etapa 2.
    db.from("protocolo_composicao").select("codigo, nome, populacao").eq("metodo", "dobras"),
    db.rpc("listar_avaliacoes", { p_aluno: avaliacao.aluno_id }),
  ]);

  // Última avaliação assinada: altura pré-preenchida e fotos de referência para o enquadramento.
  const ultima = ((anteriores.data ?? []) as { id: string; status: string; realizada_em: string }[]).find(
    (a) => a.status === "assinada" && a.id !== id && a.id !== avaliacao.versao_anterior_id,
  );
  const anterior = ultima ? ((await db.rpc("ler_avaliacao", { p_avaliacao: ultima.id })).data as AvaliacaoSessao | null) : null;

  return (
    <main className="assistente">
      <Assistente
        avaliacao={avaliacao}
        identificacao={(ident.data as Identificacao | null) ?? null}
        testes={(testes.data ?? []) as TesteBanco[]}
        protocolos={(protocolos.data ?? []) as ProtocoloBanco[]}
        catalogoDobras={ordenarProtocolosDobras((catalogoDobras.data ?? []) as { codigo: string; nome: string; populacao: string }[])}
        anterior={anterior ? { id: anterior.id, realizada_em: ultima!.realizada_em, respostas: anterior.respostas, fotos: anterior.fotos ?? [] } : null}
        etapaInicial={Number(etapa) || 1}
      />
    </main>
  );
}
