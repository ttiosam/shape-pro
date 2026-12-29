import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { core, documentosVigentes, engajamento, saude, usuarioAtual } from "@/lib/dados";
import { salvarConfigSocial } from "@/lib/comunidade-acoes";

export const dynamic = "force-dynamic";

const REVOGAVEIS = ["consentimento_saude", "consentimento_fotos", "marketing"] as const;

async function revogar(form: FormData) {
  "use server";
  const tipo = String(form.get("tipo"));
  if (!(REVOGAVEIS as readonly string[]).includes(tipo)) return;
  await (await core()).rpc("revogar_consentimento", { p_tipo: tipo });
  revalidatePath("/app/privacidade");
}

async function aceitar(form: FormData) {
  "use server";
  await (await core()).rpc("aceitar_documento", { p_documento: String(form.get("documento")) });
  revalidatePath("/app/privacidade");
}

async function pedirExclusao(form: FormData) {
  "use server";
  if (form.get("entendo") !== "on") redirect("/app/privacidade?erro=Marque que você entendeu o que será apagado.");
  const { error } = await (await core()).rpc("solicitar_exclusao", { p_motivo: String(form.get("motivo") ?? "") });
  if (error) redirect(`/app/privacidade?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/app/privacidade");
  redirect("/app/privacidade?ok=Pedido registrado. A resposta sai em até 15 dias.");
}

async function cancelarPedido() {
  "use server";
  await (await core()).rpc("cancelar_pedido_exclusao");
  revalidatePath("/app/privacidade");
  redirect("/app/privacidade?ok=Pedido de exclusão cancelado.");
}

interface Acesso {
  quem: string;
  papel: string | null;
  recurso: string;
  acao: string;
  em: string;
}

const ACOES_ACESSO: Record<string, string> = { ler: "consultou", criar: "registrou", alterar: "alterou", exportar: "exportou", excluir: "excluiu" };

interface Registro {
  tipo: string;
  versao: string;
  registrado_em: string;
  revogado_em: string | null;
}

export default async function Privacidade({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const eu = await usuarioAtual();
  const [{ data: pedidos }, { data: acessosR }, { data: social }, { data: nutriR }, { data: lojaR }] = await Promise.all([
    (await core()).from("pedido_exclusao").select("status, solicitado_em, prazo, resposta").order("solicitado_em", { ascending: false }).limit(1),
    (await saude()).rpc("acessos_aos_meus_dados", { p_limite: 50 }),
    (await engajamento()).from("config_social").select("postar_conquistas").eq("usuario_id", eu.id).maybeSingle(),
    (await saude()).rpc("acessos_nutricionista"),
    (await core()).from("usuario").select("loja:loja_referencia_id (nome)").eq("id", eu.id).maybeSingle(),
  ]);
  const postaConquistas = !!(social as { postar_conquistas: boolean } | null)?.postar_conquistas;
  const nutrisAtivos = ((nutriR ?? []) as { status: string }[]).filter((a) => a.status === "ativo").length;
  const minhaLoja = (lojaR as { loja: { nome: string } | null } | null)?.loja?.nome ?? null;
  const pedido = ((pedidos ?? []) as { status: string; solicitado_em: string; prazo: string; resposta: string | null }[])[0];
  const acessos = (acessosR ?? []) as Acesso[];
  const { data } = await (await core())
    .from("consentimento")
    .select("tipo, versao, registrado_em, revogado_em")
    .order("registrado_em", { ascending: false });
  const registros = (data ?? []) as Registro[];
  const docs = await documentosVigentes();
  const ativo = (tipo: string) => registros.some((r) => r.tipo === tipo && !r.revogado_em);

  return (
    <main>
      <h1>Privacidade e consentimentos</h1>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}
      <p className="suave">
        Seus dados de saúde ficam separados dos dados da loja e nunca são usados para ofertas.
      </p>

      <h2>O que você compartilha</h2>
      <p className="suave pequeno">Cada item é separado. O que é novo no app começa desligado e só liga se você autorizar.</p>
      <ul className="compartilhamentos">
        <li>
          <div>
            <strong>Conquistas no feed da comunidade</strong>
            <span className="suave pequeno">
              {postaConquistas ? "Ligado: níveis e desafios viram post sozinhos." : "Desligado: você publica só o que escolher."} Medidas e dados de saúde nunca vão para o feed sozinhos.
            </span>
          </div>
          <form action={salvarConfigSocial}>
            {!postaConquistas && <input type="hidden" name="postar_conquistas" value="on" />}
            <input type="hidden" name="voltar" value="/app/privacidade" />
            <button type="submit" className="secundario">{postaConquistas ? "Desligar" : "Ligar"}</button>
          </form>
        </li>
        <li>
          <div>
            <strong>Antes e depois nas comunidades</strong>
            <span className="suave pequeno">Só existe se você criar e publicar. Ao apagar o post, a imagem também é apagada.</span>
          </div>
          <Link className="botao secundario" href="/app/comunidade/grupos">Comunidades</Link>
        </li>
        <li>
          <div>
            <strong>Perfil na comunidade</strong>
            <span className="suave pequeno">Outros membros veem só seu nome, sua foto e seu nível.</span>
          </div>
          <Link className="botao secundario" href="/app/perfil">Trocar foto</Link>
        </li>
        <li>
          <div>
            <strong>Nutricionista parceiro</strong>
            <span className="suave pequeno">
              {nutrisAtivos > 0
                ? `${nutrisAtivos} com acesso de leitura às suas avaliações e treinos.`
                : "Ninguém tem acesso. Só libera se você aceitar, e dá para revogar quando quiser."}
            </span>
          </div>
          <Link className="botao secundario" href="/app/privacidade/nutricionista">Controlar</Link>
        </li>
        <li>
          <div>
            <strong>Loja de referência</strong>
            <span className="suave pequeno">
              {minhaLoja ? `${minhaLoja}. ` : "Nenhuma escolhida. "}Seu profissional e a equipe da Shape veem a loja, para marcar avaliações e eventos.
            </span>
          </div>
          <Link className="botao secundario" href="/app/perfil">Escolher</Link>
        </li>
        <li>
          <div>
            <strong>Ranking local e integrações com relógios</strong>
            <span className="suave pequeno">Ainda não existem. Quando chegarem, vão começar desligados e só entram com a sua autorização.</span>
          </div>
        </li>
      </ul>

      <h2>Autorizações</h2>
      <table>
        <tbody>
          {docs
            .filter((d) => (REVOGAVEIS as readonly string[]).includes(d.tipo))
            .map((d) => (
              <tr key={d.id}>
                <td>
                  <strong>{d.titulo}</strong>
                  <br />
                  <span className="suave">Versão {d.versao}</span>
                </td>
                <td>{ativo(d.tipo) ? "Autorizado" : "Não autorizado"}</td>
                <td>
                  {ativo(d.tipo) ? (
                    <form action={revogar}>
                      <input type="hidden" name="tipo" value={d.tipo} />
                      <button className="secundario">Revogar</button>
                    </form>
                  ) : (
                    <form action={aceitar}>
                      <input type="hidden" name="documento" value={d.id} />
                      <button className="secundario">Autorizar</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {!ativo("consentimento_saude") && (
        <p className="aviso">
          Sem o consentimento de dados de saúde, o profissional não consegue registrar avaliações
          nem prescrever treinos para você.
        </p>
      )}

      <h2>Nutricionista parceiro</h2>
      <p>
        <Link href="/app/privacidade/nutricionista" className="botao secundario">
          Ver e controlar quem tem acesso aos seus dados
        </Link>
      </p>

      <h2>Histórico de aceites</h2>
      <table>
        <thead>
          <tr>
            <th>Documento</th>
            <th>Versão</th>
            <th>Aceito em</th>
            <th>Revogado em</th>
          </tr>
        </thead>
        <tbody>
          {registros.map((r, i) => (
            <tr key={i}>
              <td>{r.tipo}</td>
              <td>{r.versao}</td>
              <td>{new Date(r.registrado_em).toLocaleString("pt-BR")}</td>
              <td>{r.revogado_em ? new Date(r.revogado_em).toLocaleString("pt-BR") : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Quem acessou seus dados de saúde</h2>
      {acessos.length === 0 ? (
        <p className="suave">Ninguém além de você.</p>
      ) : (
        <table>
          <tbody>
            {acessos.map((a, i) => (
              <tr key={i}>
                <td>{new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                <td>
                  {a.quem}
                  {a.papel && <span className="suave"> ({a.papel})</span>}
                </td>
                <td>
                  {ACOES_ACESSO[a.acao] ?? a.acao} {a.recurso}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Seus dados</h2>
      <p>
        <a className="botao secundario" href="/app/privacidade/exportar" download>
          Baixar uma cópia dos meus dados
        </a>
      </p>
      <p className="suave">
        Arquivo JSON com cadastro, consentimentos, plano e pagamentos, avaliações, treinos, mensagens e extrato de coins. Fotos e anexos
        aparecem pelo nome do arquivo.
      </p>

      <h2>Excluir meus dados</h2>
      {pedido?.status === "pendente" ? (
        <div className="cartao">
          <p>
            Pedido feito em {new Date(pedido.solicitado_em).toLocaleDateString("pt-BR")}. Resposta até{" "}
            {new Date(`${pedido.prazo}T12:00:00`).toLocaleDateString("pt-BR")}.
          </p>
          <form action={cancelarPedido}>
            <button className="secundario">Cancelar pedido</button>
          </form>
        </div>
      ) : (
        <form action={pedirExclusao} className="cartao formulario" style={{ maxWidth: 560 }}>
          {pedido?.status === "recusado" && <p className="aviso">Seu último pedido foi recusado: {pedido.resposta}</p>}
          <p>
            Apagamos avaliações, fotos, anexos, treinos, mensagens, agenda, Shape Coins e cupons, e removemos nome e contatos do cadastro.
            Seu acesso ao app é encerrado e o plano é cancelado (reembolso, quando couber, é tratado pela loja). Registros de pagamento ficam guardados sem seu nome
            pelo prazo que a lei fiscal exige.
          </p>
          <label>
            Motivo (opcional)
            <textarea name="motivo" rows={2} maxLength={500} />
          </label>
          <label className="check">
            <input type="checkbox" name="entendo" required /> Entendi que a exclusão não pode ser desfeita.
          </label>
          <button className="secundario">Pedir exclusão</button>
        </form>
      )}
    </main>
  );
}
