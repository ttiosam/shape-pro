import { gatewayAtual, processarEvento } from "@/lib/pagamentos/servidor";

export const dynamic = "force-dynamic";

/**
 * Webhook do Asaas. Configure no painel do Asaas a URL
 * https://SEU-DOMINIO/api/pagamentos/asaas com o token de autenticação igual a
 * ASAAS_WEBHOOK_TOKEN. Eventos repetidos são ignorados pelo banco.
 */
export async function POST(request: Request) {
  const gateway = gatewayAtual();
  if (!gateway || gateway.nome !== "asaas") return new Response("Gateway não configurado", { status: 503 });
  if (!gateway.webhookAutentico(request.headers)) return new Response("Não autorizado", { status: 401 });
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return new Response("Corpo inválido", { status: 400 });
  }
  let evento;
  try {
    evento = gateway.lerEvento(corpo);
  } catch {
    return new Response("Evento inválido", { status: 400 });
  }
  try {
    await processarEvento(gateway, evento, corpo);
  } catch (e) {
    // 500 faz o Asaas tentar de novo.
    console.error("webhook asaas", evento.id, (e as Error).message);
    return new Response("Erro ao processar", { status: 500 });
  }
  return Response.json({ ok: true });
}
