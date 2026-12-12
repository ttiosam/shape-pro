/** Regras e textos do acompanhamento (retenção, agenda, notificações). */

export const STATUS_RETENCAO = {
  abandono: { nome: "Abandono", classe: "erro" },
  em_risco: { nome: "Em risco", classe: "aviso" },
  oscilando: { nome: "Oscilando", classe: "aviso" },
  recuperado: { nome: "Recuperado", classe: "" },
  engajado: { nome: "Engajado", classe: "" },
} as const;
export type StatusRetencao = keyof typeof STATUS_RETENCAO;
export const ORDEM_STATUS = Object.keys(STATUS_RETENCAO) as StatusRetencao[];

export const TIPOS_EVENTO: Record<string, string> = {
  avaliacao: "Avaliação física",
  reavaliacao: "Reavaliação",
  atendimento: "Atendimento",
  teleconsulta: "Teleconsulta",
};

export const STATUS_EVENTO: Record<string, string> = {
  agendado: "agendado",
  realizado: "realizado",
  cancelado: "cancelado",
  faltou: "faltou",
  previsto: "a agendar",
};

const FUSO = "America/Sao_Paulo";

/**
 * Data (AAAA-MM-DD) e hora (HH:MM) digitadas no horário de Brasília em ISO.
 * O Brasil não tem horário de verão desde 2019, então o deslocamento é -03:00.
 */
export function dataHoraBrasilia(data: string, hora: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const d = new Date(`${data}T${hora}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Dia no horário de Brasília (AAAA-MM-DD) de um instante. */
export function diaBrasilia(iso: string | Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO }).format(new Date(iso));
}

export function horaBrasilia(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function rotuloDia(dia: string, hoje = diaBrasilia(new Date())): string {
  const amanha = diaBrasilia(new Date(new Date(`${hoje}T12:00:00-03:00`).getTime() + 86_400_000));
  if (dia === hoje) return "Hoje";
  if (dia === amanha) return "Amanhã";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long", day: "2-digit", month: "2-digit" }).format(
    new Date(`${dia}T12:00:00-03:00`),
  );
}

/** Agrupa eventos por dia (horário de Brasília), na ordem. */
export function agruparPorDia<T extends { inicio: string }>(eventos: readonly T[]): { dia: string; eventos: T[] }[] {
  const grupos = new Map<string, T[]>();
  for (const e of [...eventos].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    const d = diaBrasilia(e.inicio);
    grupos.set(d, [...(grupos.get(d) ?? []), e]);
  }
  return [...grupos].map(([dia, eventos]) => ({ dia, eventos }));
}

/** Conteúdo da notificação push. Só título, texto curto e link interno. */
export function payloadPush(n: { titulo: string; corpo: string | null; link: string | null }): string {
  return JSON.stringify({
    titulo: n.titulo.slice(0, 120),
    corpo: n.corpo?.slice(0, 300) ?? "",
    link: n.link && n.link.startsWith("/") ? n.link : "/app/notificacoes",
  });
}

/** Converte a chave pública VAPID (base64url) para o formato do PushManager. */
export function chaveVapid(base64url: string): Uint8Array {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const b64 = (base64url + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
