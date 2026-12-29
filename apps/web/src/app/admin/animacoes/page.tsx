import { exigirPapel, treinoCatalogo, urlMidia } from "@/lib/dados";
import { nomeMusculo } from "@/lib/animacoes";
import { GRUPOS } from "@/lib/treino";
import { Animacao } from "@/app/app/treino/Animacao";
import { ImportarPacote, TrocarAnimacao } from "./Importador";

export const dynamic = "force-dynamic";
export const metadata = { title: "Animações dos exercícios" };

interface Linha {
  id: string;
  nome: string;
  grupo: string;
  equipamento: string;
  nomes_alternativos: string[];
  musculos: string[];
  animacao_path: string | null;
  animacao_capa_path: string | null;
  animacao_fonte: string | null;
  modelo_3d_path: string | null;
}

export default async function Animacoes({ searchParams }: { searchParams: Promise<{ filtro?: string; grupo?: string }> }) {
  const { filtro, grupo } = await searchParams;
  const eu = await exigirPapel("admin");
  const { data } = await (await treinoCatalogo())
    .from("exercicio")
    .select("id, nome, grupo, equipamento, nomes_alternativos, musculos, animacao_path, animacao_capa_path, animacao_fonte, modelo_3d_path")
    .is("criado_por", null)
    .eq("ativo", true)
    .order("nome");
  const todos = (data ?? []) as Linha[];
  const com = todos.filter((e) => e.animacao_path).length;
  const lista = todos
    .filter((e) => (filtro === "sem" ? !e.animacao_path : filtro === "com" ? !!e.animacao_path : true))
    .filter((e) => !grupo || e.grupo === grupo);

  return (
    <main>
      <h1>Animações dos exercícios</h1>
      <p className="suave">
        A animação é a demonstração rápida em loop que o aluno vê na tela do exercício. Os vídeos gravados pela equipe, com explicação
        detalhada, entram depois, ligados ao mesmo exercício.
      </p>
      <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <div className="cartao">
          <div className="suave">Exercícios da SHAPE</div>
          <div className="preco">{todos.length}</div>
        </div>
        <div className="cartao">
          <div className="suave">Com animação</div>
          <div className="preco">{com}</div>
        </div>
        <div className="cartao">
          <div className="suave">Faltando</div>
          <div className="preco">{todos.length - com}</div>
        </div>
      </div>

      <h2>Importar um pacote</h2>
      <ImportarPacote
        usuarioId={eu.id}
        catalogo={todos.map((e) => ({ id: e.id, nome: e.nome, nomes_alternativos: e.nomes_alternativos, tem: !!e.animacao_path }))}
      />

      <h2>Catálogo</h2>
      <form className="linha" style={{ marginBottom: 16 }}>
        <select name="filtro" defaultValue={filtro ?? ""}>
          <option value="">Todos</option>
          <option value="sem">Sem animação</option>
          <option value="com">Com animação</option>
        </select>
        <select name="grupo" defaultValue={grupo ?? ""}>
          <option value="">Todos os grupos</option>
          {Object.entries(GRUPOS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button className="secundario">Filtrar</button>
      </form>
      <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
        {lista.map((e) => (
          <div key={e.id} className="cartao">
            <Animacao url={urlMidia(e.animacao_path)} capa={urlMidia(e.animacao_capa_path)} nome={e.nome} />
            <strong>{e.nome}</strong>
            <div className="suave" style={{ fontSize: "0.85rem" }}>
              {GRUPOS[e.grupo] ?? e.grupo} · {e.equipamento}
              {e.musculos.length > 0 && ` · ${e.musculos.map(nomeMusculo).join(", ")}`}
            </div>
            {e.animacao_fonte && <div className="suave" style={{ fontSize: "0.8rem" }}>Fonte: {e.animacao_fonte}</div>}
            {e.modelo_3d_path && <div className="suave" style={{ fontSize: "0.8rem" }}>Tem modelo 3D</div>}
            <TrocarAnimacao usuarioId={eu.id} exercicioId={e.id} tem={!!e.animacao_path} fonte={e.animacao_fonte} tem3d={!!e.modelo_3d_path} />
          </div>
        ))}
      </div>
    </main>
  );
}
