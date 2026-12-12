import { redirect } from "next/navigation";
import { core, saude, usuarioAtual } from "@/lib/dados";
import type { TesteBanco } from "@/lib/avaliacao";
import { FormOnline, type CampoOnline } from "./FormOnline";

export const dynamic = "force-dynamic";

const ORIENTACAO: Record<string, string> = {
  massa: "Em jejum, logo depois de acordar e ir ao banheiro, com pouca roupa.",
  perimetro_cintura: "Fita na parte mais estreita do tronco, sem apertar, ao fim de uma expiração normal.",
  perimetro_abdomen: "Fita na altura do umbigo, sem apertar, ao fim de uma expiração normal.",
  perimetro_quadril: "Fita na parte mais larga dos glúteos, pés juntos.",
  perimetro_braco_relaxado: "Braço solto ao lado do corpo, fita no meio do braço.",
  perimetro_coxa: "Fita logo abaixo da dobra do glúteo, peso nas duas pernas.",
};

export default async function AvaliacaoOnline({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const usuario = await usuarioAtual();
  const db = await saude();
  const [{ data: lista }, { data: nomes }, { data: antropo }, { data: fotosOk }] = await Promise.all([
    db.rpc("listar_avaliacoes_online"),
    db.rpc("campos_online"),
    db.from("protocolo_teste").select("campos").eq("codigo", "antropometria").maybeSingle(),
    (await core()).rpc("tem_consentimento", { p_tipo: "consentimento_fotos" }),
  ]);
  const pedido = ((lista ?? []) as { id: string; status: string; instrucoes: string | null; respostas: Record<string, number | string>; fotos: { vista: string; path: string }[] }[]).find(
    (o) => o.id === id,
  );
  if (!pedido || !(pedido.status === "enviada" || pedido.status === "respondida")) redirect("/app/avaliacoes");
  const campos: CampoOnline[] = ((nomes ?? []) as string[]).flatMap((codigo) => {
    const c = ((antropo as { campos: TesteBanco["campos"] } | null)?.campos ?? []).find((x) => x.codigo === codigo);
    return c ? [{ codigo, rotulo: c.rotulo, unidade: c.unidade, min: c.faixa.min, max: c.faixa.max, orientacao: ORIENTACAO[codigo] ?? "" }] : [];
  });

  return (
    <main>
      <h1>Avaliação online</h1>
      {pedido.instrucoes && <p className="cartao">{pedido.instrucoes}</p>}
      <p className="suave">Preencha o que conseguir medir. O profissional revisa e assina antes de virar uma avaliação.</p>
      <FormOnline id={id} alunoId={usuario.id} campos={campos} inicial={pedido.respostas ?? {}} fotosIniciais={pedido.fotos ?? []} podeFotos={fotosOk === true} />
    </main>
  );
}
