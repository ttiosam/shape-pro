import Link from "next/link";
import { core } from "@/lib/dados";
import { STATUS_RETENCAO, ORDEM_STATUS, type StatusRetencao } from "@/lib/acompanhamento";
import { reais } from "@/lib/pagamentos/gateway";

export const dynamic = "force-dynamic";

interface LinhaPlano {
  codigo: string;
  nome: string;
  avulsa: number;
  mensal: number;
  anual: number;
  receita_recorrente_centavos: number;
}
interface Painel {
  por_plano: LinhaPlano[];
  recebido_mes_centavos: number;
  em_aberto_centavos: number;
  novas_assinaturas_mes: number;
  encerradas_mes: number;
  renovacao_cancelada: number;
  avulsas_90d: number;
  avulsas_90d_convertidas: number;
  avaliacoes_mes: number;
  treinos_mes: number;
  retencao: Partial<Record<StatusRetencao, number>>;
  profissionais_ativos: number;
  clientes_sem_profissional: number;
  cupons_mes: number;
  exclusoes_pendentes: number;
  exclusoes_vencendo: number;
}

function Indicador({ rotulo, valor, nota }: { rotulo: string; valor: string | number; nota?: string }) {
  return (
    <div className="cartao indicador">
      <span className="suave">{rotulo}</span>
      <strong>{valor}</strong>
      {nota && <span className="suave">{nota}</span>}
    </div>
  );
}

export default async function PainelAdmin() {
  const { data, error } = await (await core()).rpc("painel_admin");
  if (error) return <main><p className="erro">{error.message}</p></main>;
  const p = data as Painel;
  const recorrente = p.por_plano.reduce((s, l) => s + Number(l.receita_recorrente_centavos), 0);
  const ativos = p.por_plano.reduce((s, l) => s + l.mensal + l.anual, 0);
  const conversao = p.avulsas_90d > 0 ? Math.round((p.avulsas_90d_convertidas / p.avulsas_90d) * 100) : null;

  return (
    <main>
      <h1>Painel</h1>
      {p.exclusoes_pendentes > 0 && (
        <p className={p.exclusoes_vencendo > 0 ? "erro" : "aviso"}>
          {p.exclusoes_pendentes} pedido(s) de exclusão de dados aguardando.{" "}
          {p.exclusoes_vencendo > 0 && `${p.exclusoes_vencendo} vence(m) em até 3 dias. `}
          <Link href="/admin/lgpd">Ver pedidos</Link>
        </p>
      )}

      <h2>Receita</h2>
      <div className="indicadores">
        <Indicador rotulo="Receita recorrente mensal" valor={reais(recorrente)} nota="planos mensais e anuais ativos, por mês" />
        <Indicador rotulo="Recebido neste mês" valor={reais(Number(p.recebido_mes_centavos))} />
        <Indicador rotulo="Em aberto" valor={reais(Number(p.em_aberto_centavos))} nota="pendente ou vencido" />
        <Indicador rotulo="Assinantes" valor={ativos} nota={`${p.novas_assinaturas_mes} novos e ${p.encerradas_mes} encerrados no mês`} />
        <Indicador rotulo="Renovação cancelada" valor={p.renovacao_cancelada} nota="ainda ativos até o fim do período" />
        <Indicador
          rotulo="Avulsa que virou plano"
          valor={conversao === null ? "sem dados" : `${conversao}%`}
          nota={`${p.avulsas_90d_convertidas} de ${p.avulsas_90d} nos últimos 90 dias`}
        />
      </div>

      <table>
        <thead>
          <tr>
            <th>Plano</th>
            <th>Avulsa (30 dias)</th>
            <th>Mensal</th>
            <th>Anual</th>
            <th>Receita recorrente</th>
          </tr>
        </thead>
        <tbody>
          {p.por_plano.map((l) => (
            <tr key={l.codigo}>
              <td>{l.nome}</td>
              <td>{l.avulsa}</td>
              <td>{l.mensal}</td>
              <td>{l.anual}</td>
              <td>{reais(Number(l.receita_recorrente_centavos))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <Link href="/admin/simulador" className="botao secundario">Simular a margem por plano</Link>
      </p>

      <h2>Operação</h2>
      <div className="indicadores">
        <Indicador rotulo="Avaliações assinadas no mês" valor={p.avaliacoes_mes} />
        <Indicador rotulo="Treinos concluídos no mês" valor={p.treinos_mes} />
        <Indicador rotulo="Profissionais com CREF ativo" valor={p.profissionais_ativos} />
        <Indicador rotulo="Assinantes sem profissional" valor={p.clientes_sem_profissional} nota="vincule em Pessoas e planos" />
        <Indicador rotulo="Cupons usados no mês" valor={p.cupons_mes} />
      </div>

      <h2>Retenção</h2>
      <div className="indicadores">
        {ORDEM_STATUS.map((s) => (
          <Indicador key={s} rotulo={STATUS_RETENCAO[s].nome} valor={p.retencao[s] ?? 0} />
        ))}
      </div>
      <p className="suave">Contagens gerais. O painel do admin não mostra dados de saúde de nenhum cliente.</p>
    </main>
  );
}
