/** Regras de exibição da comunidade. */

export function quandoRelativo(iso: string, agora = new Date()): string {
  const s = Math.max(0, Math.round((agora.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "agora";
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 7) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
}

export const CORES_COMUNIDADE: Record<string, string> = {
  azul: "var(--grad-destaque)",
  claro: "var(--grad-claro)",
  branco: "var(--grad-branco)",
  marinho: "var(--grad-superficie-2)",
};

export const MOTIVOS_DENUNCIA: Record<string, string> = {
  ofensivo: "Ofensivo ou desrespeitoso",
  spam: "Propaganda ou spam",
  saude: "Expõe dados de saúde de alguém",
  imagem: "Foto imprópria ou de outra pessoa",
  outro: "Outro motivo",
};
