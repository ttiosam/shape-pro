import Link from "next/link";
import { usuarioAtual } from "@/lib/dados";
import { CompartilharCard } from "./Compartilhar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Card para Stories" };

export default async function Stories({ searchParams }: { searchParams: Promise<{ post?: string; chave?: string; presave?: string; t?: string }> }) {
  const { post, chave, presave, t } = await searchParams;
  await usuarioAtual();
  const q = post ? `post=${encodeURIComponent(post)}` : chave ? `chave=${encodeURIComponent(chave)}` : presave && t ? `presave=${encodeURIComponent(presave)}&t=${encodeURIComponent(t)}` : null;
  if (!q) {
    return (
      <main>
        <p>Escolha uma conquista no seu perfil ou no feed para gerar o card.</p>
        <Link href="/app/perfil" className="botao secundario">Ir para o perfil</Link>
      </main>
    );
  }
  const src = `/app/comunidade/stories/imagem?${q}`;
  return (
    <main className="stories">
      <Link href="/app/comunidade" className="voltar">← Comunidade</Link>
      <h1>Mostre sua conquista</h1>
      <p className="suave">O card tem só o seu nome, foto e números de constância. Nada de medidas ou dados de saúde.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Card da conquista para Stories" className="previa-stories" width={1080} height={1920} />
      <CompartilharCard src={src} nome="meu-shape-conquista.png" />
    </main>
  );
}
