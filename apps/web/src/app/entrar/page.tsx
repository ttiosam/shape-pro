import { FormEntrar } from "./form";

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ voltar?: string; erro?: string }>;
}) {
  const { voltar, erro } = await searchParams;
  const destino = voltar?.startsWith("/") && !voltar.startsWith("//") ? voltar : "/app";
  return (
    <main>
      <h1>Entrar</h1>
      {erro === "perfil" && <p className="erro">Não encontramos o seu perfil. Fale com a loja.</p>}
      {erro === "link" && (
        <p className="erro">O link não funcionou. Ele pode ter expirado ou ter sido aberto em outro navegador. Peça um novo abaixo.</p>
      )}
      <FormEntrar destino={destino} />
    </main>
  );
}
