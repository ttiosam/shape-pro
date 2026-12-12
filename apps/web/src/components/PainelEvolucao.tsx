import { carregarEvolucao } from "@/lib/resultados";
import { AntesDepois } from "./AntesDepois";
import { GraficoEvolucao } from "./GraficoEvolucao";

/** Gráficos de evolução (um por indicador) e antes e depois das fotos. */
export async function PainelEvolucao({ alunoId }: { alunoId?: string }) {
  const { series, fotos } = await carregarEvolucao(alunoId);
  return (
    <>
      <h2>Medidas e resultados</h2>
      {series.length === 0 ? (
        <p className="suave">Os gráficos aparecem a partir da segunda avaliação assinada.</p>
      ) : (
        <div className="graficos">
          {series.map((s) => (
            <GraficoEvolucao key={s.chave} serie={s} />
          ))}
        </div>
      )}
      <h2>Antes e depois</h2>
      <AntesDepois fotos={fotos} />
    </>
  );
}
