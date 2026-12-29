import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { Gerador } from "./Gerador";

export const dynamic = "force-dynamic";
export const metadata = { title: "Antes e depois" };

export default async function PaginaAntesDepois({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cliente?: string }>;
}) {
  const { id } = await params;
  const eu = await usuarioAtual();
  const deCliente = (await searchParams).cliente === "1" && eu.papel === "admin";
  const eng = await engajamento();
  const [{ data: c }, { data: membro }] = await Promise.all([
    eng.from("comunidade").select("id, nome, fechada, ativa, antes_depois").eq("id", id).maybeSingle(),
    eng.rpc("eh_membro", { p_comunidade: id }),
  ]);
  if (!c || !c.ativa) notFound();
  if (!c.antes_depois) redirect(`/app/comunidade/${id}`);
  if (!membro && !deCliente) redirect(`/app/comunidade/${id}?erro=${encodeURIComponent("Entre na comunidade para criar seu antes e depois.")}`);

  return (
    <main className="comunidade">
      <Link href={`/app/comunidade/${id}`} className="voltar">← {c.nome}</Link>
      <header>
        <h1>{deCliente ? "Resultado de um cliente" : "Seu antes e depois"}</h1>
        <p className="suave" style={{ margin: 0 }}>
          {deCliente && "Para quem já tem resultado e ainda não está no app. O post sai em nome da moderação. "}
          As fotos ficam no seu aparelho. Só a imagem pronta vai para a comunidade, e só se você publicar.
        </p>
      </header>
      <Gerador deCliente={deCliente} usuarioId={eu.id} comunidade={{ id, nome: c.nome, fechada: c.fechada }} />
    </main>
  );
}
