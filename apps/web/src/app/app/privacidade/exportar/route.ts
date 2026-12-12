import { NextResponse } from "next/server";
import { supabaseServidor } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Baixa a cópia dos dados do titular logado (LGPD, art. 18). */
export async function GET() {
  const supabase = await supabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/entrar", process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"));
  const { data, error } = await supabase.schema("core").rpc("exportar_meus_dados");
  if (error) return NextResponse.json({ erro: error.message }, { status: 400 });
  const dia = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="shape-pro-meus-dados-${dia}.json"`,
      "cache-control": "no-store",
    },
  });
}
