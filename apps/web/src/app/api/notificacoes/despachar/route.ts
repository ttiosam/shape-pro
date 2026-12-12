import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { payloadPush } from "@/lib/acompanhamento";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Envia por push as notificações ainda não enviadas. Chamado por uma tarefa
 * agendada (Supabase Cron com pg_net, ou outro agendador) com o cabeçalho
 * Authorization: Bearer <CRON_SECRET>.
 */
export async function POST(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${env.cronSecret()}`) {
    return new Response("Não autorizado", { status: 401 });
  }
  webpush.setVapidDetails(env.vapidContato(), env.vapidPublica(), env.vapidPrivada());
  const db = createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), { auth: { persistSession: false } }).schema("engajamento");

  const { data, error } = await db.rpc("push_pendentes", { p_limite: 200 });
  if (error) return Response.json({ erro: error.message }, { status: 500 });
  const linhas = (data ?? []) as { notificacao_id: string; titulo: string; corpo: string | null; link: string | null; endpoint: string | null; p256dh: string; auth: string }[];

  const enviadas = new Set<string>();
  let falhas = 0;
  await Promise.all(
    linhas.map(async (l) => {
      if (!l.endpoint) return;
      try {
        await webpush.sendNotification({ endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } }, payloadPush(l), { TTL: 86_400 });
        enviadas.add(l.notificacao_id);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // Inscrição expirada ou cancelada no navegador: remove.
        if (status === 404 || status === 410) await db.rpc("remover_inscricao_push", { p_endpoint: l.endpoint! });
        falhas += 1;
      }
    }),
  );
  const ids = [...new Set(linhas.map((l) => l.notificacao_id))];
  if (ids.length) await db.rpc("marcar_push_enviado", { p_ids: ids });
  return Response.json({ enviadas: enviadas.size, falhas });
}
