import { renderToBuffer } from "@react-pdf/renderer";
import type { Resumo } from "../resumo";
import { DocumentoAvaliacao, type ExtrasPdf } from "./DocumentoAvaliacao";

export type { ExtrasPdf, FotoPdf } from "./DocumentoAvaliacao";

export async function gerarPdf(resumo: Resumo, extras?: ExtrasPdf): Promise<Buffer> {
  return renderToBuffer(<DocumentoAvaliacao resumo={resumo} extras={extras} />);
}
