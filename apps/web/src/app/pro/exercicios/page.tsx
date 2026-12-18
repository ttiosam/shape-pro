import { treinoCatalogo, urlMidia, usuarioAtual } from "@/lib/dados";
import { GRUPOS } from "@/lib/treino";
import { Animacao, Musculos } from "@/app/app/treino/Animacao";
import { NovoExercicio } from "./NovoExercicio";

export const dynamic = "force-dynamic";

interface Exercicio {
  id: string;
  nome: string;
  grupo: string;
  equipamento: string;
  instrucoes: string | null;
  midia_path: string | null;
  animacao_path: string | null;
  animacao_capa_path: string | null;
  musculos: string[] | null;
  musculos_secundarios: string[] | null;
  criado_por: string | null;
  compartilhado: boolean;
}

export default async function Biblioteca({ searchParams }: { searchParams: Promise<{ grupo?: string; q?: string }> }) {
  const { grupo, q } = await searchParams;
  const usuario = await usuarioAtual();
  let consulta = (await treinoCatalogo()).from("exercicio").select("*").eq("ativo", true).order("nome");
  if (grupo) consulta = consulta.eq("grupo", grupo);
  if (q) consulta = consulta.ilike("nome", `%${q.replace(/[%_]/g, "")}%`);
  const { data } = await consulta;
  const lista = (data ?? []) as Exercicio[];

  return (
    <main>
      <h1>Biblioteca de exercícios</h1>
      <form className="linha" style={{ marginBottom: 16 }}>
        <input name="q" defaultValue={q} placeholder="Buscar pelo nome" />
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
        {lista.map((e) => {
          return (
            <div key={e.id} className="cartao">
              {(e.animacao_path || e.midia_path) && (
                <Animacao url={urlMidia(e.animacao_path)} capa={urlMidia(e.animacao_capa_path)} midia={urlMidia(e.midia_path)} nome={e.nome} />
              )}
              <strong>{e.nome}</strong>
              <div className="suave">
                {GRUPOS[e.grupo] ?? e.grupo} · {e.equipamento}
                {e.criado_por === usuario.id ? " · meu" : e.criado_por ? " · de outro profissional" : " · SHAPE"}
              </div>
              <Musculos principais={e.musculos ?? []} secundarios={e.musculos_secundarios ?? []} />
              {e.instrucoes && <p style={{ fontSize: "0.9rem" }}>{e.instrucoes}</p>}
            </div>
          );
        })}
      </div>
      <h2>Novo exercício</h2>
      <NovoExercicio usuarioId={usuario.id} />
    </main>
  );
}
