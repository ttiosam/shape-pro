import { NextResponse } from "next/server";
import { engajamento, usuarioAtual } from "@/lib/dados";
import { BUCKET_COMUNIDADE } from "@/lib/antes-depois";
import { supabaseServidor } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Imagem de antes e depois de um post. O banco e o storage só entregam a quem pode ver o post. */
export async function GET(_req: Request, { params }: { params: Promise<{ post: string }> }) {
  const { post } = await params;
  await usuarioAtual();
  const { data } = await (await engajamento()).from("post").select("imagem_path").eq("id", post).maybeSingle();
  if (!data?.imagem_path) return new NextResponse("Imagem não encontrada", { status: 404 });
  const { data: arquivo } = await (await supabaseServidor()).storage.from(BUCKET_COMUNIDADE).download(data.imagem_path);
  if (!arquivo) return new NextResponse("Imagem não encontrada", { status: 404 });
  return new NextResponse(arquivo, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600" },
  });
}
