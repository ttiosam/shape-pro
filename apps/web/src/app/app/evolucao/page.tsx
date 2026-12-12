import { PainelEvolucao } from "@/components/PainelEvolucao";
import { usuarioAtual } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function MinhaEvolucao() {
  await usuarioAtual();
  return (
    <main>
      <h1>Minha evolução</h1>
      <PainelEvolucao />
    </main>
  );
}
