import type { Metadata } from "next";
import { FormNovaSenha } from "./form";

export const metadata: Metadata = { robots: { index: false } };

export default function NovaSenha() {
  return (
    <main>
      <h1>Criar nova senha</h1>
      <FormNovaSenha />
    </main>
  );
}
