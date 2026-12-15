import { documentosVigentes } from "@/lib/dados";
import { FormCadastro } from "./form";

export const dynamic = "force-dynamic";

export default async function Cadastro() {
  const docs = await documentosVigentes();
  return (
    <main>
      <h1>Criar conta</h1>
      <p className="suave">O Meu Shape é para maiores de 18 anos. Leva menos de 2 minutos.</p>
      <FormCadastro documentos={docs} />
    </main>
  );
}
