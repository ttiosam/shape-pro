import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { engajamento, loja, usuarioAtual } from "@/lib/dados";
import type { Temporada } from "@/lib/temporadas";
import { urlAvatar, iniciais } from "@/lib/avatar";
import { chamadaDoCard, primeiroEUltimoNome, tamanhoDestaque, type ConquistaCard } from "@/lib/stories";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const raiz = process.cwd();
const arquivo = (p: string) => readFile(join(raiz, p));

/** PNG 1080 × 1920 da conquista (?post=<id> já publicado, ou ?chave=<conquista>). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const eu = await usuarioAtual();
  const eng = await engajamento();

  let conquista: ConquistaCard | null = null;
  let comunidade: string | null = null;
  const post = url.searchParams.get("post");
  const chave = url.searchParams.get("chave");
  if (post) {
    const { data } = await eng.rpc("feed", { p_post: post });
    const p = ((data ?? []) as { autor_id: string; conquista: ConquistaCard | null; comunidade_nome: string | null }[])[0];
    if (p && p.autor_id === eu.id && p.conquista) {
      conquista = p.conquista;
      comunidade = p.comunidade_nome;
    }
  } else if (chave) {
    const { data } = await eng.rpc("minhas_conquistas_compartilhaveis");
    conquista = ((data ?? []) as (ConquistaCard & { chave: string })[]).find((c) => c.chave === chave) ?? null;
  } else if (url.searchParams.get("presave")) {
    const { data } = await (await loja()).rpc("ver_temporada", { p_temporada: url.searchParams.get("t") });
    const t = data as Temporada | null;
    const p = t?.produtos.find((x) => x.id === url.searchParams.get("presave") && x.pre_save);
    if (t && p) conquista = { tipo: "pre_save", titulo: p.nome, detalhe: `Temporada ${t.nome}`, valor: t.nome };
  }
  if (!conquista) return new Response("Conquista não encontrada", { status: 404 });

  const [{ data: painel }, anton, outfit500, outfit700, logo] = await Promise.all([
    eng.rpc("meu_painel"),
    arquivo("src/assets/fontes/Anton-Regular.ttf"),
    arquivo("src/assets/fontes/Outfit-500.ttf"),
    arquivo("src/assets/fontes/Outfit-700.ttf"),
    arquivo("public/marca/logo-branco.png"),
  ]);
  const p = painel as { semanas_seguidas: number; total_treinos: number; nivel: string };
  const { linha, destaque } = chamadaDoCard(conquista);
  const foto = urlAvatar(eu.avatar_path);
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  const numeros: [string, string][] = [
    [String(p.semanas_seguidas), p.semanas_seguidas === 1 ? "semana seguida" : "semanas seguidas"],
    [String(p.total_treinos), "treinos no total"],
    [p.nivel, "nível atual"],
  ];

  return new ImageResponse(
    (
      <div style={{ width: 1080, height: 1920, display: "flex", flexDirection: "column", backgroundImage: "linear-gradient(160deg, #52CDF8 0%, #00A7E1 45%, #0092C6 100%)", color: "#00171F", fontFamily: "Outfit", padding: "120px 90px 110px", position: "relative" }}>
        <div style={{ position: "absolute", right: -200, top: 560, width: 760, height: 760, borderRadius: 180, backgroundImage: "linear-gradient(145deg, #0089B5 0%, #005F85 100%)", boxShadow: "0 0 90px rgba(0, 23, 31, 0.35)", transform: "rotate(18deg)", display: "flex" }} />
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={logoSrc} width={300} height={251} style={{ position: "relative" }} />
        <div style={{ display: "flex", alignItems: "center", marginTop: 70, position: "relative" }}>
          {foto ? (
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            <img src={foto} width={170} height={170} style={{ borderRadius: 85, border: "8px solid #00171F", objectFit: "cover" }} />
          ) : (
            <div style={{ width: 170, height: 170, borderRadius: 85, border: "8px solid #00171F", background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, fontWeight: 700 }}>
              {iniciais(eu.nome)}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 36 }}>
            <span style={{ fontSize: 58, fontWeight: 700 }}>{primeiroEUltimoNome(eu.nome)}</span>
            {comunidade && <span style={{ fontSize: 38 }}>{comunidade}</span>}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 90, position: "relative" }}>
          <span style={{ fontFamily: "Anton", fontSize: 96, textTransform: "uppercase", lineHeight: 1.1 }}>{linha}</span>
          <span style={{ fontFamily: "Anton", fontSize: tamanhoDestaque(destaque), color: "#FFFFFF", textTransform: "uppercase", lineHeight: 1.05 }}>{destaque}</span>
        </div>
        <div style={{ display: "flex", backgroundImage: "linear-gradient(150deg, #002A3B 0%, #00171F 60%, #000F15 100%)", boxShadow: "0 0 70px rgba(0, 23, 31, 0.45)", color: "#FFFFFF", borderRadius: 64, padding: "48px 44px", marginTop: 70, position: "relative" }}>
          {numeros.map(([n, r]) => (
            <div key={r} style={{ display: "flex", flexDirection: "column", flex: 1, paddingRight: 20 }}>
              <span style={{ fontFamily: "Anton", fontSize: n.length > 5 ? 56 : 84, color: "#00A7E1", lineHeight: 1.1 }}>{n}</span>
              <span style={{ fontSize: 28, lineHeight: 1.2 }}>{r}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", marginTop: "auto", position: "relative" }}>
          <span style={{ fontSize: 44, fontWeight: 700 }}>Evoluindo com o Meu Shape</span>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      fonts: [
        { name: "Anton", data: anton, weight: 400, style: "normal" },
        { name: "Outfit", data: outfit500, weight: 400, style: "normal" },
        { name: "Outfit", data: outfit700, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
