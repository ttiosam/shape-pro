"use client";

import { useState, useTransition } from "react";
import { criarLink, revogarLink } from "./acoes";

export interface LinkCompartilhado {
  id: string;
  criado_em: string;
  expira_em: string;
  revogado_em: string | null;
  acessos: number;
}

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function Compartilhar({ avaliacaoId, links }: { avaliacaoId: string; links: LinkCompartilhado[] }) {
  const [horas, setHoras] = useState(72);
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const texto = url ? `Resultado da avaliação física (link válido por ${horas} h): ${url}` : "";

  return (
    <section className="cartao nao-imprimir" style={{ marginBottom: 16 }}>
      <h2>Compartilhar</h2>
      <p className="suave">
        O link mostra os resultados sem fotos nem anamnese, expira sozinho e pode ser cancelado. Cada acesso fica registrado.
      </p>
      <div className="linha">
        <select value={horas} onChange={(e) => setHoras(Number(e.target.value))} aria-label="Validade do link">
          <option value={24}>Válido por 24 horas</option>
          <option value={72}>Válido por 3 dias</option>
          <option value={168}>Válido por 7 dias</option>
        </select>
        <button
          type="button"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await criarLink(avaliacaoId, horas);
              if (r.erro) setErro(r.erro);
              else setUrl(`${window.location.origin}/c/${r.token}`);
            })
          }
        >
          Criar link
        </button>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {url && (
        <div className="linha" style={{ marginTop: 8 }}>
          <input readOnly value={url} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 240 }} aria-label="Link" />
          <button type="button" className="secundario" onClick={() => navigator.clipboard?.writeText(url)}>
            Copiar
          </button>
          <a className="botao secundario" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className="botao secundario" href={`mailto:?subject=${encodeURIComponent("Avaliação física")}&body=${encodeURIComponent(texto)}`}>
            E-mail
          </a>
        </div>
      )}
      {links.length > 0 && (
        <table style={{ marginTop: 12 }}>
          <tbody>
            {links.map((l) => {
              const ativo = !l.revogado_em && new Date(l.expira_em) > new Date();
              return (
                <tr key={l.id}>
                  <td>criado em {dataHora(l.criado_em)}</td>
                  <td>{ativo ? `vale até ${dataHora(l.expira_em)}` : l.revogado_em ? "cancelado" : "expirado"}</td>
                  <td>{l.acessos} acesso(s)</td>
                  <td>
                    {ativo && (
                      <button type="button" className="secundario" disabled={pendente} onClick={() => iniciar(async () => void (await revogarLink(avaliacaoId, l.id)))}>
                        Cancelar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
