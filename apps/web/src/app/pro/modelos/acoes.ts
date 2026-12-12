"use server";

import { revalidatePath } from "next/cache";
import { saude } from "@/lib/dados";

export interface CampoModelo {
  codigo: string;
  rotulo: string;
  unidade: string;
  faixa: { min: number; max: number };
  tentativas: number;
  regra: "unica" | "melhor_maior" | "melhor_menor" | "media" | "mediana";
  lados?: boolean;
}

export async function salvarModelo(p: {
  id: string | null;
  nome: string;
  descricao: string;
  campos: CampoModelo[];
  compartilhado: boolean;
}): Promise<{ erro?: string; id?: string }> {
  const { data, error } = await (await saude()).rpc("salvar_modelo_personalizado", {
    p_id: p.id,
    p_nome: p.nome,
    p_descricao: p.descricao || null,
    p_campos: p.campos,
    p_compartilhado: p.compartilhado,
  });
  revalidatePath("/pro/modelos");
  return error ? { erro: error.message } : { id: data as string };
}
