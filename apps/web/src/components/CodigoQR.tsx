import QRCode from "qrcode";

/** QR em SVG gerado no servidor, com o código legível embaixo (para digitar se a câmera falhar). */
export default async function CodigoQR({ codigo, rotulo }: { codigo: string; rotulo: string }) {
  const svg = await QRCode.toString(codigo, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return (
    <figure className="codigo-qr">
      <div role="img" aria-label={`${rotulo}: ${codigo}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>
        <code>{codigo.replace(/^(.{4})(.*)$/, "$1 $2")}</code>
      </figcaption>
    </figure>
  );
}
