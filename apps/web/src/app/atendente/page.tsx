import { redirect } from "next/navigation";
import { loja } from "@/lib/dados";
import { descreverBeneficio, normalizarCodigo, tipoDeCodigo, type TipoRecompensa } from "@/lib/gamificacao";
import { reais } from "@/lib/pagamentos/gateway";
import { diaEHora, TAMANHO_UNICO } from "@/lib/temporadas";
import LerQR from "./LerQR";

export const dynamic = "force-dynamic";

interface Consulta {
  encontrado: boolean;
  tipo?: "cupom" | "membro" | "reserva";
  produto?: string;
  tamanho?: string;
  preco_centavos?: number | null;
  loja?: string;
  codigo?: string;
  cliente?: string;
  assinatura_ativa?: boolean;
  plano?: string | null;
  desconto_pct?: number;
  recompensa?: string;
  recompensa_tipo?: TipoRecompensa;
  recompensa_valor?: number | null;
  status?: keyof typeof STATUS;
  valido_ate?: string;
  usado_em?: string | null;
  loja_valida?: boolean;
}

async function validar(form: FormData) {
  "use server";
  const lojaId = String(form.get("loja"));
  const codigo = normalizarCodigo(String(form.get("codigo") ?? ""));
  const { error } = await (await loja()).rpc("validar_cupom", { p_codigo: codigo, p_loja: lojaId });
  const q = new URLSearchParams({ loja: lojaId, codigo });
  q.set(error ? "erro" : "ok", error ? error.message : "Cupom baixado. Aplique o benefício na venda.");
  redirect(`/atendente?${q}`);
}

async function entregar(form: FormData) {
  "use server";
  const lojaId = String(form.get("loja"));
  const codigo = normalizarCodigo(String(form.get("codigo") ?? ""));
  const { error } = await (await loja()).rpc("entregar_reserva", { p_codigo: codigo, p_loja: lojaId });
  const q = new URLSearchParams({ loja: lojaId, codigo });
  q.set(error ? "erro" : "ok", error ? error.message : "Retirada registrada.");
  redirect(`/atendente?${q}`);
}

const STATUS = {
  ativo: "Válido", usado: "Já usado", expirado: "Vencido", cancelado: "Cancelado",
  ativa: "Válida", retirada: "Já retirada", vencida: "Vencida", cancelada: "Cancelada",
} as const;

export default async function Caixa({
  searchParams,
}: {
  searchParams: Promise<{ loja?: string; codigo?: string; erro?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const db = await loja();
  const { data: lojas } = await db.rpc("minhas_lojas");
  const lista = (lojas ?? []) as { id: string; nome: string }[];
  const lojaId = sp.loja && lista.some((l) => l.id === sp.loja) ? sp.loja : lista.length === 1 ? lista[0]!.id : undefined;
  const codigo = sp.codigo ? normalizarCodigo(sp.codigo) : "";

  let consulta: Consulta | null = null;
  let erroConsulta: string | null = null;
  if (lojaId && codigo) {
    const tipo = tipoDeCodigo(codigo);
    if (!tipo) erroConsulta = "Código em formato inválido.";
    else {
      const { data, error } = await db.rpc(tipo === "reserva" ? "consultar_reserva" : "consultar_codigo", { p_codigo: codigo, p_loja: lojaId });
      if (error) erroConsulta = error.message;
      else consulta = data as Consulta;
    }
  }

  return (
    <main>
      <h1>Caixa: cupons, reservas e cartão de membro</h1>
      {lista.length === 0 && <p className="erro">Você não está vinculado a nenhuma loja. Peça ao administrador.</p>}
      {sp.erro && <p className="erro" role="alert">{sp.erro}</p>}
      {sp.ok && <p className="aviso">{sp.ok}</p>}

      <form method="get" className="cartao formulario" style={{ maxWidth: 480 }}>
        {lista.length > 1 && (
          <label>
            Loja
            <select name="loja" defaultValue={lojaId} required>
              {lista.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        {lista.length === 1 && <input type="hidden" name="loja" value={lojaId} />}
        <label>
          Código do cupom, da reserva ou do cartão
          <input name="codigo" defaultValue={codigo} autoComplete="off" required autoFocus style={{ textTransform: "uppercase" }} />
        </label>
        <div className="linha">
          <button>Consultar</button>
          <LerQR campo="codigo" />
        </div>
      </form>

      {erroConsulta && <p className="erro">{erroConsulta}</p>}
      {consulta && !consulta.encontrado && <p className="erro">Código não encontrado.</p>}
      {consulta?.encontrado && (
        <section className="cartao" aria-live="polite">
          <h2>{consulta.tipo === "cupom" ? "Cupom" : consulta.tipo === "reserva" ? "Reserva da temporada" : "Cartão de membro"}</h2>
          <p>
            Cliente: <strong>{consulta.cliente}</strong>
          </p>
          <p>
            {consulta.assinatura_ativa ? (
              <>
                Plano {consulta.plano} ativo: <strong>{Number(consulta.desconto_pct)}% de preço de membro</strong>.
              </>
            ) : (
              "Sem plano ativo: sem preço de membro."
            )}
          </p>
          {consulta.tipo === "cupom" && (
            <>
              <p>
                Recompensa: <strong>{consulta.recompensa}</strong> ({descreverBeneficio(consulta.recompensa_tipo!, consulta.recompensa_valor ?? null)})
              </p>
              <p>
                Situação: <strong>{STATUS[consulta.status!]}</strong>
                {consulta.status === "ativo" && ` até ${new Date(consulta.valido_ate!).toLocaleDateString("pt-BR")}`}
                {consulta.usado_em && ` em ${new Date(consulta.usado_em).toLocaleString("pt-BR")}`}
              </p>
              {!consulta.loja_valida && <p className="erro">Este cupom vale só em outra loja.</p>}
              {consulta.status === "ativo" && consulta.loja_valida && (
                <form action={validar}>
                  <input type="hidden" name="loja" value={lojaId} />
                  <input type="hidden" name="codigo" value={consulta.codigo} />
                  <button>Dar baixa no cupom</button>
                </form>
              )}
            </>
          )}
          {consulta.tipo === "reserva" && (
            <>
              <p>
                Produto: <strong>{consulta.produto}{consulta.tamanho === TAMANHO_UNICO ? "" : `, tamanho ${consulta.tamanho}`}</strong>
              </p>
              {consulta.preco_centavos != null && (
                <p>
                  Cobrar: <strong>{reais(Math.round((consulta.preco_centavos * (100 - Number(consulta.desconto_pct ?? 0))) / 100))}</strong>
                  {Number(consulta.desconto_pct) > 0 && ` (preço cheio ${reais(consulta.preco_centavos)})`}
                </p>
              )}
              <p>
                Situação: <strong>{STATUS[consulta.status!]}</strong>
                {consulta.status === "ativa" && ` até ${diaEHora(consulta.valido_ate!)}`}
                {consulta.usado_em && ` em ${diaEHora(consulta.usado_em)}`}
              </p>
              {!consulta.loja_valida && <p className="erro">Esta reserva é para a loja {consulta.loja}.</p>}
              {consulta.status === "ativa" && consulta.loja_valida && (
                <form action={entregar}>
                  <input type="hidden" name="loja" value={lojaId} />
                  <input type="hidden" name="codigo" value={consulta.codigo} />
                  <button>Recebi o pagamento e entreguei</button>
                </form>
              )}
            </>
          )}
        </section>
      )}
      <p className="suave">A consulta fica registrada. O caixa vê só primeiro nome, plano e o benefício; nenhum dado de saúde.</p>
    </main>
  );
}
