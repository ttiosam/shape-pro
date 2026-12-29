import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { core, exigirPapel } from "@/lib/dados";
import { gatewayAtual } from "@/lib/pagamentos/servidor";
import { clienteServico } from "@/lib/servico";

export const dynamic = "force-dynamic";

const voltar = (q: string): never => redirect(`/admin/lgpd?${q}`);

interface Pedido {
  id: string;
  usuario_id: string;
  motivo: string | null;
  status: "pendente" | "concluido" | "cancelado" | "recusado";
  solicitado_em: string;
  prazo: string;
  resolvido_em: string | null;
  resposta: string | null;
  usuario: { nome: string; email: string | null } | null;
}

async function executar(form: FormData) {
  "use server";
  await exigirPapel("admin");
  const pedido = String(form.get("pedido"));
  const usuario = String(form.get("usuario"));
  if (form.get("confirmo") !== "on") voltar("erro=Marque a confirmação: a exclusão não pode ser desfeita.");
  const servico = clienteServico();
  const avisos: string[] = [];

  // 1. Renovação no gateway: cancela antes de apagar, para não haver nova cobrança.
  const { data: recorrentes } = await servico
    .schema("core")
    .from("assinatura")
    .select("gateway, gateway_ref")
    .eq("usuario_id", usuario)
    .in("status", ["ativa", "pendente", "inadimplente"])
    .not("gateway_ref", "is", null);
  const gateway = gatewayAtual();
  for (const a of (recorrentes ?? []) as { gateway: string; gateway_ref: string }[]) {
    if (!gateway || a.gateway !== gateway.nome) {
      avisos.push(`Cancele a assinatura ${a.gateway_ref} direto no ${a.gateway}.`);
      continue;
    }
    try {
      await gateway.cancelarAssinatura(a.gateway_ref);
    } catch (e) {
      avisos.push(`Não foi possível cancelar ${a.gateway_ref} no gateway (${(e as Error).message}); cancele no painel do Asaas.`);
    }
  }

  // 2. Banco (como o admin logado, com auditoria).
  const { data: paths, error } = await (await core()).rpc("executar_exclusao", { p_pedido: pedido });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);

  // 3. Arquivos e login.
  const lista = (paths ?? []) as string[];
  for (let i = 0; i < lista.length; i += 100) {
    const { error: e } = await servico.storage.from("saude").remove(lista.slice(i, i + 100));
    if (e) avisos.push(`Arquivos: ${e.message}`);
  }
  const { data: avatares } = await servico.storage.from("avatares").list(usuario);
  if (avatares?.length) {
    const { error: e } = await servico.storage
      .from("avatares")
      .remove(avatares.map((a) => `${usuario}/${a.name}`));
    if (e) avisos.push(`Foto de perfil: ${e.message}`);
  }
  for (;;) {
    const { data: imagens, error: eLista } = await servico.storage.from("comunidade").list(usuario);
    const { error: e } = imagens?.length
      ? await servico.storage.from("comunidade").remove(imagens.map((a) => `${usuario}/${a.name}`))
      : { error: null };
    if (eLista ?? e) avisos.push(`Imagens da comunidade: ${(eLista ?? e)!.message}`);
    if (eLista || e || (imagens?.length ?? 0) < 100) break;
  }
  const { error: eAuth } = await servico.auth.admin.updateUserById(usuario, {
    email: `excluido-${usuario}@excluido.invalid`,
    email_confirm: true,
    phone: "",
    user_metadata: {},
    ban_duration: "876000h",
  });
  if (eAuth) avisos.push(`Login: ${eAuth.message}`);

  revalidatePath("/admin/lgpd");
  voltar(
    avisos.length
      ? `aviso=${encodeURIComponent(`Exclusão feita, com pendências: ${avisos.join(" ")}`)}`
      : `ok=${encodeURIComponent(`Exclusão concluída. ${lista.length} arquivo(s) apagado(s) e login desativado.`)}`,
  );
}

async function recusar(form: FormData) {
  "use server";
  await exigirPapel("admin");
  const { error } = await (await core()).rpc("recusar_exclusao", {
    p_pedido: String(form.get("pedido")),
    p_resposta: String(form.get("resposta") ?? ""),
  });
  if (error) voltar(`erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/lgpd");
  voltar("ok=Recusa registrada e enviada ao titular.");
}

export default async function Lgpd({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string; aviso?: string }> }) {
  const { erro, ok, aviso } = await searchParams;
  const { data } = await (await core())
    .from("pedido_exclusao")
    .select("id, usuario_id, motivo, status, solicitado_em, prazo, resolvido_em, resposta, usuario:usuario_id(nome, email)")
    .order("solicitado_em", { ascending: false })
    .limit(100);
  const pedidos = (data ?? []) as unknown as Pedido[];
  const pendentes = pedidos.filter((p) => p.status === "pendente");
  const hoje = new Date().toISOString().slice(0, 10);

  return (
    <main>
      <h1>LGPD: pedidos de exclusão</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {aviso && <p className="aviso">{aviso}</p>}
      {ok && <p className="aviso">{ok}</p>}
      <p className="suave">
        Prazo de resposta: 15 dias. A exclusão apaga avaliações, fotos, anexos, treinos, mensagens, agenda, notificações, coins e cupons;
        anonimiza o cadastro (nome, e-mail, telefone, nascimento) e desativa o login. Ficam, sem nome ou contato, os registros de assinatura e
        pagamento (obrigação fiscal) e os logs de auditoria. Exportação dos dados: o próprio titular baixa em Privacidade.
      </p>

      <h2>Pendentes</h2>
      {pendentes.length === 0 && <p className="suave">Nenhum pedido pendente.</p>}
      {pendentes.map((p) => (
        <section key={p.id} className="cartao">
          <h3 style={{ marginTop: 0 }}>{p.usuario?.nome}</h3>
          <p>
            {p.usuario?.email} · pedido em {new Date(p.solicitado_em).toLocaleDateString("pt-BR")} ·{" "}
            <span className={p.prazo <= hoje ? "erro" : undefined}>prazo {new Date(`${p.prazo}T12:00:00`).toLocaleDateString("pt-BR")}</span>
          </p>
          {p.motivo && <p className="suave">Motivo informado: {p.motivo}</p>}
          <div className="grade">
            <form action={executar} className="formulario">
              <input type="hidden" name="pedido" value={p.id} />
              <input type="hidden" name="usuario" value={p.usuario_id} />
              <label className="check">
                <input type="checkbox" name="confirmo" required /> Confirmo: a exclusão não pode ser desfeita.
              </label>
              <button>Executar exclusão</button>
            </form>
            <form action={recusar} className="formulario">
              <input type="hidden" name="pedido" value={p.id} />
              <label>
                Recusar (explique ao titular o fundamento legal)
                <textarea name="resposta" rows={2} minLength={10} required />
              </label>
              <button className="secundario">Recusar</button>
            </form>
          </div>
        </section>
      ))}

      <h2>Histórico</h2>
      <table>
        <tbody>
          {pedidos
            .filter((p) => p.status !== "pendente")
            .map((p) => (
              <tr key={p.id}>
                <td>{new Date(p.solicitado_em).toLocaleDateString("pt-BR")}</td>
                <td>{p.usuario?.nome}</td>
                <td>{p.status}</td>
                <td>{p.resolvido_em && new Date(p.resolvido_em).toLocaleDateString("pt-BR")}</td>
                <td className="suave">{p.resposta}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </main>
  );
}
