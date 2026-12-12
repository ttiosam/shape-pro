export function Midia({ url, nome }: { url: string | null | undefined; nome: string }) {
  if (!url) return null;
  return /\.(mp4|webm)$/i.test(url) ? (
    <video src={url} muted loop playsInline controls aria-label={`Demonstração: ${nome}`} className="midia-exercicio" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={`Demonstração: ${nome}`} className="midia-exercicio" loading="lazy" />
  );
}
