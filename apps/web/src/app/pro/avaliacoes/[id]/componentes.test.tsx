import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BlocoPostural } from "./BlocoPostural";
import { Cronometro } from "./Cronometro";

const nada = () => {};

describe("componentes da sessão", () => {
  it("postural sem consentimento de fotos avisa e não oferece câmera", () => {
    const html = renderToStaticMarkup(
      <BlocoPostural
        alunoId="a"
        postural={{ achados: [{ vista: "anterior", regiao: "Joelhos", desvio: "Valgo", grau: "moderado" }] }}
        fotos={[]}
        fotosPendentes={[]}
        consentimentoFotos={false}
        editavel
        onSalvar={nada}
        onEnviarFoto={nada}
        onRemoverFoto={nada}
      />,
    );
    expect(html).toContain("não autorizou fotos");
    expect(html).not.toContain("Tirar ou escolher foto");
    expect(html).toContain("Joelhos: Valgo");
  });

  it("postural com consentimento oferece foto por vista", () => {
    const html = renderToStaticMarkup(
      <BlocoPostural alunoId="a" postural={{}} fotos={[]} fotosPendentes={[]} consentimentoFotos editavel onSalvar={nada} onEnviarFoto={nada} onRemoverFoto={nada} />,
    );
    expect(html.match(/Tirar ou escolher foto/g)).toHaveLength(4);
  });

  it("cronômetro regressivo mostra a duração", () => {
    expect(renderToStaticMarkup(<Cronometro duracao={720} />)).toContain("12:00");
    expect(renderToStaticMarkup(<Cronometro />)).toContain("00:00.0");
  });
});
