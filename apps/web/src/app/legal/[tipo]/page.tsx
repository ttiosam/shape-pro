import { notFound } from "next/navigation";
import { documentosVigentes } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function DocumentoLegal({ params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const doc = (await documentosVigentes()).find((d) => d.tipo === tipo);
  if (!doc) notFound();
  return (
    <main>
      <h1>{doc.titulo}</h1>
      <p className="suave">Versão {doc.versao}</p>
      <div style={{ whiteSpace: "pre-wrap" }}>{doc.conteudo}</div>
    </main>
  );
}
