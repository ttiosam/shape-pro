import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { GatewayAsaas } from "./asaas";
import type { EventoGateway, GatewayPagamento } from "./gateway";

/** Gateway configurado (hoje o Asaas). Nulo se as chaves não estiverem definidas. */
export function gatewayAtual(): GatewayPagamento | null {
  const apiKey = process.env.ASAAS_API_KEY;
  const webhookToken = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!apiKey || !webhookToken) return null;
  return new GatewayAsaas({ apiKey, webhookToken, ambiente: process.env.ASAAS_AMBIENTE === "producao" ? "producao" : "sandbox" });
}

/** Cliente com service_role: só para funções de pagamento que o navegador não pode chamar. */
export function bancoServico() {
  return createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), { auth: { persistSession: false } }).schema("core");
}

/** Processa um evento do gateway e aplica o crédito da avaliação quando o banco pedir. */
export async function processarEvento(gateway: GatewayPagamento, evento: EventoGateway, bruto: unknown) {
  const db = bancoServico();
  const { data, error } = await db.rpc("processar_evento_gateway", {
    p_id: evento.id,
    p_gateway: gateway.nome,
    p_tipo: evento.tipo,
    p_dados: evento.dados,
    p_bruto: bruto,
  });
  if (error) throw new Error(error.message);
  const ajuste = (data as { ajustar_valor?: { pagamento_id: string; ref: string; valor_centavos: number } } | null)?.ajustar_valor;
  if (ajuste) {
    try {
      await gateway.alterarValorCobranca(ajuste.ref, ajuste.valor_centavos, evento.dados.cobranca?.vencimento ?? "");
    } catch {
      // O gateway recusou: a cobrança fica com o valor cheio e o crédito volta.
      await db.rpc("devolver_credito", { p_pagamento: ajuste.pagamento_id });
    }
  }
  return data;
}
