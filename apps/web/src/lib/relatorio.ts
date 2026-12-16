import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { saude } from "./dados";
import { supabaseServidor } from "./supabase/server";
import { compararAvaliacoes, VISTAS_FOTO, type AvaliacaoComparavel } from "./avaliacao-fisica";
import { catalogoComparacao } from "./comparacao";
import type { ExtrasPdf, FotoPdf } from "./pdf/gerar";

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Logo branco do Meu Shape (para a faixa azul do PDF). */
export async function logoPdf(): Promise<Buffer | undefined> {
  try {
    return await readFile(join(process.cwd(), "public/marca/logo-branco.png"));
  } catch {
    return undefined;
  }
}

/** JPEG ou PNG pela assinatura do arquivo; outros formatos (HEIC etc.) ficam fora do PDF. */
export function formatoImagem(b: Buffer): "jpg" | "png" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
}

async function baixar(paths: string[]): Promise<Map<string, { data: Buffer; format: "jpg" | "png" }>> {
  const out = new Map<string, { data: Buffer; format: "jpg" | "png" }>();
  if (!paths.length) return out;
  const storage = (await supabaseServidor()).storage.from("saude");
  await Promise.all(
    paths.map(async (p) => {
      const { data } = await storage.download(p);
      if (!data) return;
      const buf = Buffer.from(await data.arrayBuffer());
      const format = formatoImagem(buf);
      if (format) out.set(p, { data: buf, format });
    }),
  );
  return out;
}

type Lida = AvaliacaoComparavel & {
  aluno_id: string;
  status: string;
  consentimento_fotos?: boolean;
  fotos?: { vista: string; path: string }[];
};

/**
 * Extras do relatório completo (titular ou profissional): logo, comparação com
 * a avaliação assinada anterior e fotos, quando o aluno autorizou.
 */
export async function extrasDoRelatorio(avaliacao: Lida): Promise<ExtrasPdf> {
  const db = await saude();
  const logo = await logoPdf();
  const { data: lista } = await db.rpc("listar_avaliacoes", { p_aluno: avaliacao.aluno_id });
  const anteriorItem = ((lista ?? []) as { id: string; status: string; realizada_em: string }[])
    .filter((a) => a.status === "assinada" && a.id !== avaliacao.id && a.realizada_em < avaliacao.realizada_em)
    .sort((x, y) => y.realizada_em.localeCompare(x.realizada_em))[0];
  const anterior = anteriorItem ? ((await db.rpc("ler_avaliacao", { p_avaliacao: anteriorItem.id })).data as Lida | null) : null;

  const extras: ExtrasPdf = { logo };
  if (anterior) {
    const cat = await catalogoComparacao();
    extras.comparacao = {
      antes: dataCurta(anterior.realizada_em),
      depois: dataCurta(avaliacao.realizada_em),
      linhas: compararAvaliacoes({ antes: anterior, depois: avaliacao, ...cat }),
    };
  }

  if (avaliacao.consentimento_fotos && avaliacao.fotos?.length) {
    const ultima = (a: Lida | null, vista: string) => a?.fotos?.filter((f) => f.vista === vista).at(-1)?.path;
    const caminhos = VISTAS_FOTO.flatMap((v) => [ultima(avaliacao, v.codigo), ultima(anterior, v.codigo)]).filter((p): p is string => Boolean(p));
    const imagens = await baixar(caminhos);
    const fotos: FotoPdf[] = [];
    for (const v of VISTAS_FOTO) {
      const atual = imagens.get(ultima(avaliacao, v.codigo) ?? "");
      if (!atual) continue;
      fotos.push({ vista: v.nome, atual, anterior: imagens.get(ultima(anterior, v.codigo) ?? "") });
    }
    if (fotos.length) extras.fotos = fotos;
  }
  return extras;
}
