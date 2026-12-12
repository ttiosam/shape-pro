import { saude, usuarioAtual } from "@/lib/dados";
import type { CampoModelo } from "./acoes";
import { EditorModelo } from "./EditorModelo";

export const dynamic = "force-dynamic";

interface Modelo {
  id: string;
  nome: string;
  descricao: string | null;
  campos: CampoModelo[];
  compartilhado: boolean;
  criado_por: string;
}

export default async function Modelos({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const { editar } = await searchParams;
  const usuario = await usuarioAtual();
  const { data } = await (await saude()).from("modelo_personalizado").select("*").eq("ativo", true).order("nome");
  const modelos = (data ?? []) as Modelo[];
  const emEdicao = modelos.find((m) => m.id === editar && m.criado_por === usuario.id);

  return (
    <main>
      <h1>Modelos de avaliação personalizada</h1>
      <p className="suave">
        Crie os campos de um teste que não está no catálogo. O modelo vale só para registro e acompanhamento; ele não usa fórmulas nem
        classificações.
      </p>
      <table>
        <tbody>
          {modelos.map((m) => (
            <tr key={m.id}>
              <td>
                <strong>{m.nome}</strong>
                <br />
                <span className="suave">{m.campos.map((c) => c.rotulo).join(", ")}</span>
              </td>
              <td>{m.compartilhado ? "compartilhado" : "só meu"}</td>
              <td>{m.criado_por === usuario.id && <a href={`/pro/modelos?editar=${m.id}`}>Editar</a>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>{emEdicao ? `Editar: ${emEdicao.nome}` : "Novo modelo"}</h2>
      <EditorModelo key={emEdicao?.id ?? "novo"} inicial={emEdicao} />
    </main>
  );
}
