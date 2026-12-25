import Link from "next/link";
import { loja } from "@/lib/dados";
import { ARTES, diaCurto, meioDia, VIDEOS } from "@/lib/temporadas";
import { criarTemporada } from "./acoes";
import { EscolhaBanner } from "./EscolhaBanner";

export const dynamic = "force-dynamic";

interface Linha {
  id: string;
  numero: number;
  nome: string;
  inicio: string;
  fim: string;
  status: "rascunho" | "publicada";
}

function situacao(t: Linha, hoje: string): [string, string] {
  if (t.status === "rascunho") return ["Rascunho", "alerta"];
  if (hoje > t.fim) return ["Encerrada", ""];
  return [hoje < t.inicio ? "Publicada, começa em breve" : "No ar", "ok"];
}

export default async function Temporadas({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const { erro, ok } = await searchParams;
  const { data } = await (await loja()).from("temporada").select("id, numero, nome, inicio, fim, status").order("numero", { ascending: false });
  const lista = (data ?? []) as Linha[];
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <main>
      <div className="cabecalho-pagina">
        <div>
          <h1>Temporadas</h1>
          <p className="suave">Cada campanha vira um evento no app: banner, vídeo, conteúdos, missões e, se quiser, um produto com pré-save.</p>
        </div>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok-msg" role="status">✓ {ok}</p>}
      <ul className="lista-pessoas">
        {lista.map((t) => {
          const [nome, classe] = situacao(t, hoje);
          return (
            <li key={t.id}>
              <Link href={`/admin/temporadas/${t.id}`}>
                <span className="nome">
                  <strong>{t.nome}</strong>
                  <span className="suave">Temporada {t.numero}</span>
                </span>
                <span>
                  {diaCurto(meioDia(t.inicio))} a {diaCurto(meioDia(t.fim))} de {t.fim.slice(0, 4)}
                </span>
                <span>
                  <span className={`etiqueta ${classe}`}>{nome}</span>
                </span>
                <span className="seta">Configurar →</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <h2>Criar temporada</h2>
      <form action={criarTemporada} className="cartao pilha">
        <div className="campos">
          <label>
            Nome do tema
            <input name="nome" required minLength={3} maxLength={40} />
          </label>
          <label>
            Começa em
            <input name="inicio" type="date" required />
          </label>
          <label>
            Termina em
            <input name="fim" type="date" required />
          </label>
        </div>
        <EscolhaBanner />
        <p className="suave pequeno" style={{ margin: 0 }}>Se o vídeo ainda não estiver pronto, o app mostra a imagem. Dá para trocar quando quiser.</p>
        <div className="acoes-form">
          <button>Criar rascunho</button>
          <span className="suave pequeno">Os clientes só veem depois que você publicar.</span>
        </div>
      </form>

      <h2>Tamanhos das artes</h2>
      <p className="suave">Prepare os arquivos nestas medidas. Você anexa cada um dentro da temporada.</p>
      <table>
        <thead>
          <tr>
            <th>Peça</th>
            <th>Pixels</th>
            <th>Formato</th>
          </tr>
        </thead>
        <tbody>
          {[...Object.values(VIDEOS), ...Object.values(ARTES)].map((a) => (
            <tr key={a.nome}>
              <td>{a.nome}</td>
              <td>
                <strong>
                  {a.largura} × {a.altura}
                </strong>
              </td>
              <td>{a.dica}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
