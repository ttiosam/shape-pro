import { renderToBuffer } from "@react-pdf/renderer";
import type { Resumo } from "../resumo";
import { DocumentoAvaliacao } from "./DocumentoAvaliacao";

export async function gerarPdf(resumo: Resumo): Promise<Buffer> {
  return renderToBuffer(<DocumentoAvaliacao resumo={resumo} />);
}
