"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { core, usuarioAtual } from "@/lib/dados";
import { cpfValido, creditoAplicavel, diaMais, type Forma } from "@/lib/pagamentos/gateway";
import { bancoServico, gatewayAtual } from "@/lib/pagamentos/servidor";

const FORMAS: Forma[] = ["pix", "cartao", "boleto", "indefinido"];

const voltar = (msg: string): never => redirect(`/app/planos?erro=${encodeURIComponent(msg)}`);

export async function iniciarCheckout(form: FormData) {
  const usuario = await usuarioAtual();
  const plano = String(form.get("plano") ?? "");
  const periodicidade = String(form.get("periodicidade") ?? "");
  const forma = String(form.get("forma") ?? "indefinido") as Forma;
  const cpf = cpfValido(String(form.get("cpf") ?? ""));
  if (!["avulsa", "mensal", "anual"].includes(periodicidade) || !FORMAS.includes(forma)) voltar("Escolha inválida.");
  if (!cpf) voltar("Confira o CPF: o gateway exige um CPF válido para emitir a cobrança.");

  const gateway = gatewayAtual();
  if (!gateway) voltar("O pagamento online ainda não está ativo. Fale com a loja para ativar seu plano.");

  const { data: prep, error } = await (await core()).rpc("preparar_checkout", { p_plano: plano, p_periodicidade: periodicidade });
  if (error) voltar(error.message);
  const p = ((prep ?? []) as { plano_id: string; plano_nome: string; valor_centavos: number; credito_centavos: number }[])[0]!;

  const servico = bancoServico();
  const h = await headers();
  const origem = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const assinaturaId = randomUUID();
  let url: string | null = null;
  try {
    const { data: refExistente } = await servico.rpc("cliente_no_gateway", { p_usuario: usuario.id, p_gateway: gateway!.nome });
    const cliente =
      (refExistente as string | null) ??
      (await gateway!.criarCliente({ nome: usuario.nome, email: usuario.email, cpf: cpf!, telefone: usuario.telefone, referencia: usuario.id }));
    const base = {
      cliente,
      valorCentavos: p.valor_centavos,
      forma,
      descricao: `Meu Shape · ${p.plano_nome}${periodicidade === "anual" ? " (anual)" : periodicidade === "mensal" ? " (mensal)" : ""}`,
      referencia: assinaturaId,
      urlRetorno: `${origem}/app/pagamentos?retorno=1`,
    };
    let assinaturaRef: string | null = null;
    let cobranca;
    if (periodicidade === "avulsa") {
      cobranca = await gateway!.criarCobrancaAvulsa({ ...base, vencimento: diaMais(2) });
    } else {
      const s = await gateway!.criarAssinatura({ ...base, ciclo: periodicidade as "mensal" | "anual", vencimento: diaMais(0) });
      assinaturaRef = s.ref;
      cobranca = s.primeiraCobranca;
    }
    let credito = periodicidade === "avulsa" ? 0 : creditoAplicavel(p.valor_centavos, p.credito_centavos);
    if (credito > 0) {
      try {
        await gateway!.alterarValorCobranca(cobranca.ref, p.valor_centavos - credito, cobranca.vencimento ?? diaMais(0));
      } catch {
        credito = 0;
      }
    }
    const { error: e2 } = await servico.rpc("registrar_checkout", {
      p_usuario: usuario.id,
      p_plano: p.plano_id,
      p_periodicidade: periodicidade,
      p_gateway: gateway!.nome,
      p_cliente_ref: cliente,
      p_assinatura_ref: assinaturaRef,
      p_cobranca: { ...cobranca, referencia_externa: assinaturaId, valor_centavos: p.valor_centavos - credito },
      p_credito_aplicado: credito,
    });
    if (e2) throw new Error(e2.message);
    url = cobranca.url_fatura ?? null;
  } catch (e) {
    voltar(`Não foi possível criar a cobrança: ${(e as Error).message}`);
  }
  redirect(url ?? "/app/pagamentos");
}
