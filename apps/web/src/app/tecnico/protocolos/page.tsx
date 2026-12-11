import { exigirGestorCatalogo, saude } from "@/lib/dados";
import { BLOCOS } from "@shape/protocolos";
import { aprovar, desativar, importarTabela, salvarEquacao } from "../acoes";

export const dynamic = "force-dynamic";

interface Variante {
  sexo: string;
  idadeMin?: number;
  idadeMax?: number;
  dobrasSomadas: string[];
  outrasMedidas: string[];
  expressao: string | null;
}

interface Composicao {
  codigo: string;
  nome: string;
  saida: string;
  variantes: Variante[];
  populacao: string;
  referencia: string;
  status: string;
  observacao: string | null;
  versao: number;
  ativo: boolean;
  aprovado_em: string | null;
}

interface Teste {
  codigo: string;
  nome: string;
  bloco: number;
  maximo: boolean;
  versao: number;
  ativo: boolean;
  referencia: string | null;
}

interface Tabela {
  codigo: string;
  indicador: string;
  fonte: string;
  observacao: string | null;
  aprovado_em: string | null;
}

interface Bateria {
  codigo: string;
  nome: string;
  blocos: number[];
  protocolos_composicao: string[];
  observacao: string | null;
  bateria_item: { teste_codigo: string; ordem: number }[];
}

const data = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR") : null);

function Acoes({ tipo, codigo, ativo, rt }: { tipo: string; codigo: string; ativo: boolean; rt: boolean }) {
  return (
    <div className="linha">
      {rt && !ativo && (
        <form action={aprovar}>
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="codigo" value={codigo} />
          <button>Aprovar e ativar</button>
        </form>
      )}
      {ativo && (
        <form action={desativar}>
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="codigo" value={codigo} />
          <button className="secundario">Desativar</button>
        </form>
      )}
    </div>
  );
}

export default async function Protocolos({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { erro, ok } = await searchParams;
  const { rt } = await exigirGestorCatalogo();
  const db = await saude();
  const [composicao, testes, tabelas, baterias] = await Promise.all([
    db.from("protocolo_composicao").select("*").order("codigo"),
    db.from("protocolo_teste").select("codigo, nome, bloco, maximo, versao, ativo, referencia").order("bloco").order("codigo"),
    db.from("tabela_normativa").select("codigo, indicador, fonte, observacao, aprovado_em").order("codigo"),
    db.from("bateria").select("codigo, nome, blocos, protocolos_composicao, observacao, bateria_item(teste_codigo, ordem)").eq("padrao", true).order("codigo"),
  ]);

  return (
    <main>
      <h1>Protocolos e tabelas</h1>
      <p className="suave">
        Nenhum protocolo, teste ou tabela vale na avaliação até o responsável técnico aprovar.
        Mudar uma equação cria nova versão e exige nova aprovação.
        {!rt && " Você está como administrador: pode editar e desativar, mas só o responsável técnico aprova."}
      </p>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="aviso">{ok}</p>}

      <h2>Composição corporal</h2>
      {((composicao.data ?? []) as Composicao[]).map((p) => (
        <article key={p.codigo} className="cartao" style={{ marginBottom: 16 }}>
          <div className="linha" style={{ justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>
              {p.nome} <span className="etiqueta">v{p.versao}</span>{" "}
              <span className="etiqueta">{p.ativo ? `ativo desde ${data(p.aprovado_em)}` : "inativo"}</span>
            </h3>
            <Acoes tipo="composicao" codigo={p.codigo} ativo={p.ativo} rt={rt} />
          </div>
          <p className="suave">
            {p.referencia} · {p.populacao} ·{" "}
            {p.status === "conferido_com_documento" ? "equação conferida com o documento da SHAPE" : "aguardando validação técnica"}
            {p.observacao && <><br />{p.observacao}</>}
          </p>
          <table>
            <thead>
              <tr>
                <th>Sexo e idade</th>
                <th>Medidas</th>
                <th>Equação ({p.saida === "densidade" ? "densidade" : "% de gordura"})</th>
              </tr>
            </thead>
            <tbody>
              {p.variantes.map((v, i) => (
                <tr key={i}>
                  <td>
                    {v.sexo}
                    {v.idadeMin != null && ` · ${v.idadeMin} a ${v.idadeMax} anos`}
                  </td>
                  <td>
                    {v.dobrasSomadas.length > 0 && <>S = {v.dobrasSomadas.join(" + ")}<br /></>}
                    {v.outrasMedidas.join(", ")}
                  </td>
                  <td>
                    <form action={salvarEquacao} className="linha">
                      <input type="hidden" name="codigo" value={p.codigo} />
                      <input type="hidden" name="indice" value={i} />
                      <input
                        name="expressao"
                        defaultValue={v.expressao ?? ""}
                        placeholder="Equação a cadastrar"
                        style={{ minWidth: 320, fontFamily: "monospace" }}
                        aria-label="Equação"
                      />
                      <button className="secundario">Salvar</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ))}

      <h2>Tabelas normativas</h2>
      <table>
        <thead>
          <tr>
            <th>Tabela</th>
            <th>Fonte</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {((tabelas.data ?? []) as Tabela[]).map((t) => (
            <tr key={t.codigo}>
              <td>
                {t.codigo}
                <br />
                <span className="suave">{t.indicador}</span>
              </td>
              <td>
                {t.fonte}
                {t.observacao && <div className="suave">{t.observacao}</div>}
              </td>
              <td>{t.aprovado_em ? `aprovada em ${data(t.aprovado_em)}` : "aguardando aprovação"}</td>
              <td>
                <Acoes tipo="tabela" codigo={t.codigo} ativo={Boolean(t.aprovado_em)} rt={rt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <details className="cartao" style={{ marginTop: 16 }}>
        <summary>Importar tabela normativa</summary>
        <form action={importarTabela} className="formulario" style={{ marginTop: 12 }}>
          <label>
            Código
            <input name="codigo" required placeholder="vo2_cooper_acsm" />
          </label>
          <label>
            Indicador
            <input name="indicador" required placeholder="vo2_cooper" />
          </label>
          <label>
            Fonte (obrigatória)
            <input name="fonte" required placeholder="ACSM's Guidelines, 11ª ed., tabela 4.9" />
          </label>
          <label>
            Faixas (JSON)
            <textarea
              name="faixas"
              rows={6}
              required
              style={{ fontFamily: "monospace" }}
              placeholder='[{"sexo":"masculino","idadeMin":20,"idadeMax":29,"de":null,"ate":38,"rotulo":"Fraco"}]'
            />
            <span className="suave">
              sexo: masculino, feminino ou ambos. de: limite inferior inclusivo; ate: limite superior exclusivo; null deixa aberto.
            </span>
          </label>
          <button>Importar</button>
        </form>
      </details>

      <h2>Testes da sessão</h2>
      <table>
        <thead>
          <tr>
            <th>Bloco</th>
            <th>Teste</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {((testes.data ?? []) as Teste[]).map((t) => (
            <tr key={t.codigo}>
              <td>
                {t.bloco}. {BLOCOS.find((b) => b.numero === t.bloco)?.nome}
              </td>
              <td>
                {t.nome} {t.maximo && <span className="etiqueta">teste máximo</span>}
                {t.referencia && <div className="suave">{t.referencia}</div>}
              </td>
              <td>
                v{t.versao} · {t.ativo ? "ativo" : "inativo"}
              </td>
              <td>
                <Acoes tipo="teste" codigo={t.codigo} ativo={t.ativo} rt={rt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Baterias padrão</h2>
      <div className="grade">
        {((baterias.data ?? []) as Bateria[]).map((b) => (
          <article key={b.codigo} className="cartao">
            <h3>{b.nome}</h3>
            <p className="suave">
              Blocos {b.blocos.join(", ")}
              {b.protocolos_composicao.length > 0 && ` · composição: ${b.protocolos_composicao.join(", ")}`}
            </p>
            {b.observacao && <p className="suave">{b.observacao}</p>}
            <ol>
              {[...b.bateria_item]
                .sort((x, y) => x.ordem - y.ordem)
                .map((i) => (
                  <li key={i.teste_codigo}>{i.teste_codigo}</li>
                ))}
            </ol>
          </article>
        ))}
      </div>
    </main>
  );
}
