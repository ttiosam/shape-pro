import { redirect } from "next/navigation";
import { saude } from "@/lib/dados";
import type { ProtocoloBanco, TesteBanco } from "@/lib/avaliacao";
import { Sessao, type AvaliacaoSessao } from "./Sessao";

export const dynamic = "force-dynamic";

export default async function PaginaAvaliacao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bloco?: string }>;
}) {
  const { id } = await params;
  const { bloco } = await searchParams;
  const db = await saude();
  const { data, error } = await db.rpc("ler_avaliacao", { p_avaliacao: id });
  if (error || !data) redirect("/pro?erro=avaliacao");
  const avaliacao = data as AvaliacaoSessao;

  const [testes, protocolos, envio, anteriores, modelos] = await Promise.all([
    db.from("protocolo_teste").select("*").eq("ativo", true).order("bloco"),
    db.from("protocolo_composicao").select("*").eq("ativo", true).order("nome"),
    avaliacao.anamnese_envio_id
      ? db.rpc("ler_anamnese", { p_envio: avaliacao.anamnese_envio_id })
      : Promise.resolve({ data: null }),
    db.rpc("listar_avaliacoes", { p_aluno: avaliacao.aluno_id }),
    db.from("modelo_personalizado").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  // Reaproveitamento: valores da última avaliação assinada pré-preenchem a sessão.
  const ultima = ((anteriores.data ?? []) as { id: string; status: string }[]).find(
    (a) => a.status === "assinada" && a.id !== id && a.id !== avaliacao.versao_anterior_id,
  );
  const anterior = ultima ? (await db.rpc("ler_avaliacao", { p_avaliacao: ultima.id })).data : null;

  let baterias: string[] = [];
  if (avaliacao.bateria_codigo) {
    const { data: b } = await db
      .from("bateria")
      .select("bateria_item(teste_codigo, ordem)")
      .eq("codigo", avaliacao.bateria_codigo)
      .maybeSingle();
    baterias = ((b?.bateria_item ?? []) as { teste_codigo: string; ordem: number }[])
      .sort((x, y) => x.ordem - y.ordem)
      .map((i) => i.teste_codigo);
  }

  return (
    <main>
      <Sessao
        avaliacao={avaliacao}
        testes={(testes.data ?? []) as TesteBanco[]}
        protocolos={(protocolos.data ?? []) as ProtocoloBanco[]}
        testesDaBateria={baterias}
        anamneseEnviada={(envio.data as { respostas: Record<string, string>; parq_algum_sim: boolean | null } | null) ?? null}
        respostasAnteriores={(anterior as AvaliacaoSessao | null)?.respostas ?? []}
        blocoInicial={Number(bloco) || 1}
        modelos={(modelos.data ?? []) as { id: string; nome: string }[]}
      />
    </main>
  );
}
