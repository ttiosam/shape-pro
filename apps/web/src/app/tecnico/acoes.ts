"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { compilar } from "@shape/protocolos";
import { exigirGestorCatalogo, saude } from "@/lib/dados";

const CAMINHO = "/tecnico/protocolos";
const TIPOS = new Set(["composicao", "teste", "tabela"]);

function voltar(erro?: string, ok?: string): never {
  const q = erro ? `?erro=${encodeURIComponent(erro)}` : ok ? `?ok=${encodeURIComponent(ok)}` : "";
  redirect(`${CAMINHO}${q}`);
}

export async function aprovar(form: FormData) {
  await exigirGestorCatalogo();
  const tipo = String(form.get("tipo"));
  if (!TIPOS.has(tipo)) voltar("Tipo inválido");
  const { error } = await (await saude()).rpc("aprovar", { p_tipo: tipo, p_codigo: String(form.get("codigo")) });
  revalidatePath(CAMINHO);
  voltar(error?.message, "Aprovado.");
}

export async function desativar(form: FormData) {
  await exigirGestorCatalogo();
  const tipo = String(form.get("tipo"));
  if (!TIPOS.has(tipo)) voltar("Tipo inválido");
  const { error } = await (await saude()).rpc("desativar", { p_tipo: tipo, p_codigo: String(form.get("codigo")) });
  revalidatePath(CAMINHO);
  voltar(error?.message, "Desativado.");
}

/** Variáveis que uma equação de composição pode usar. */
const VARIAVEIS_PERMITIDAS = new Set([
  "S",
  "idade",
  "massa",
  "estatura",
  "sexo_masculino",
  "perimetro_abdomen",
  "perimetro_quadril",
  "perimetro_cintura",
]);

export async function salvarEquacao(form: FormData) {
  await exigirGestorCatalogo();
  const codigo = String(form.get("codigo"));
  const indice = Number(form.get("indice"));
  const expressao = String(form.get("expressao") ?? "").trim();
  try {
    const f = compilar(expressao);
    const proibidas = f.variaveis.filter((v) => !VARIAVEIS_PERMITIDAS.has(v));
    if (proibidas.length) voltar(`Variáveis não permitidas: ${proibidas.join(", ")}`);
  } catch (e) {
    if ((e as Error).name === "ErroExpressao") voltar(`Equação inválida: ${(e as Error).message}`);
    throw e;
  }
  const db = await saude();
  const { data, error } = await db.from("protocolo_composicao").select("variantes").eq("codigo", codigo).single();
  if (error || !data) voltar(error?.message ?? "Protocolo não encontrado");
  const variantes = data.variantes as { expressao: string | null }[];
  if (!Number.isInteger(indice) || !variantes[indice]) voltar("Variante inválida");
  variantes[indice]!.expressao = expressao;
  const r = await db.from("protocolo_composicao").update({ variantes }).eq("codigo", codigo);
  revalidatePath(CAMINHO);
  voltar(r.error?.message, "Equação salva como nova versão. Aprove para ativar.");
}

interface FaixaEntrada {
  sexo: string;
  idadeMin: number;
  idadeMax: number;
  de: number | null;
  ate: number | null;
  rotulo: string;
}

function validarFaixas(bruto: string): FaixaEntrada[] {
  let faixas: unknown;
  try {
    faixas = JSON.parse(bruto);
  } catch {
    voltar("As faixas precisam estar em JSON válido.");
  }
  if (!Array.isArray(faixas) || faixas.length === 0) voltar("Informe ao menos uma faixa.");
  for (const f of faixas as FaixaEntrada[]) {
    const ok =
      ["masculino", "feminino", "ambos"].includes(f.sexo) &&
      Number.isFinite(f.idadeMin) &&
      Number.isFinite(f.idadeMax) &&
      (f.de === null || Number.isFinite(f.de)) &&
      (f.ate === null || Number.isFinite(f.ate)) &&
      typeof f.rotulo === "string" &&
      f.rotulo.trim() !== "";
    if (!ok) voltar(`Faixa inválida: ${JSON.stringify(f)}`);
  }
  return faixas as FaixaEntrada[];
}

export async function importarTabela(form: FormData) {
  const { usuario } = await exigirGestorCatalogo();
  const codigo = String(form.get("codigo") ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_]+$/.test(codigo)) voltar("Código deve ter só letras minúsculas, números e _.");
  const fonte = String(form.get("fonte") ?? "").trim();
  if (fonte.length < 5) voltar("Cite a fonte da tabela.");
  const faixas = validarFaixas(String(form.get("faixas") ?? ""));
  const { error } = await (await saude()).from("tabela_normativa").insert({
    codigo,
    indicador: String(form.get("indicador") ?? "").trim(),
    fonte,
    faixas,
    criado_por: usuario.id,
  });
  revalidatePath(CAMINHO);
  voltar(error?.message, "Tabela importada. Aguarda aprovação do responsável técnico.");
}
