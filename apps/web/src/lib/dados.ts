import { redirect } from "next/navigation";
import { supabaseServidor } from "./supabase/server";

export type Papel = "cliente" | "profissional" | "nutricionista" | "medico" | "atendente" | "admin";

export interface Usuario {
  id: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  data_nascimento: string;
  sexo: "masculino" | "feminino";
  papel: Papel;
  avatar_path: string | null;
}

export interface Plano {
  id: string;
  codigo: string;
  nome: string;
  descricao: string;
  preco_avulso_centavos: number | null;
  preco_mensal_centavos: number | null;
  preco_anual_mensal_centavos: number | null;
  dias_acesso_avulso: number | null;
  inclui_chat: boolean;
  inclui_teleconsulta: boolean;
  desconto_membro_pct: number;
  ordem: number;
  ativo: boolean;
}

export interface DocumentoLegal {
  id: string;
  tipo: string;
  versao: string;
  titulo: string;
  conteudo: string;
  obrigatorio: boolean;
}

export async function core() {
  return (await supabaseServidor()).schema("core");
}

/** Usuário logado com perfil; redireciona para /entrar se não houver sessão. */
export async function usuarioAtual(): Promise<Usuario> {
  const supabase = await supabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/entrar");
  const { data, error } = await supabase
    .schema("core")
    .from("usuario")
    .select("id, nome, email, telefone, data_nascimento, sexo, papel, avatar_path")
    .eq("id", user.id)
    .single();
  if (error || !data) redirect("/entrar?erro=perfil");
  return data as Usuario;
}

export async function exigirPapel(...papeis: Papel[]): Promise<Usuario> {
  const u = await usuarioAtual();
  if (!papeis.includes(u.papel)) redirect("/app?erro=sem-permissao");
  return u;
}

export async function planosAtivos(): Promise<Plano[]> {
  const { data } = await (await core()).from("plano").select("*").eq("ativo", true).order("ordem");
  return (data ?? []) as Plano[];
}

export async function documentosVigentes(): Promise<DocumentoLegal[]> {
  const { data } = await (await core())
    .from("documento_legal")
    .select("id, tipo, versao, titulo, conteudo, obrigatorio")
    .eq("vigente", true);
  return (data ?? []) as DocumentoLegal[];
}

export interface PlanoAtivo {
  plano_codigo: string;
  plano_nome: string;
  fim: string | null;
  inclui_chat: boolean;
  inclui_teleconsulta: boolean;
  desconto_membro_pct: number;
  periodicidade: "avulsa" | "mensal" | "anual";
  origem: "manual" | "gateway";
  renovacao_cancelada_em: string | null;
}

export async function planoAtivo(): Promise<PlanoAtivo | null> {
  const { data } = await (await core()).rpc("plano_ativo");
  return ((data as PlanoAtivo[] | null) ?? [])[0] ?? null;
}

export async function saude() {
  return (await supabaseServidor()).schema("saude");
}

export async function ehResponsavelTecnico(): Promise<boolean> {
  const { data } = await (await core()).rpc("eh_responsavel_tecnico");
  return data === true;
}

/** Admin ou responsável técnico (gestão do catálogo de protocolos). */
export async function exigirGestorCatalogo(): Promise<{ usuario: Usuario; rt: boolean }> {
  const usuario = await usuarioAtual();
  const rt = await ehResponsavelTecnico();
  if (usuario.papel !== "admin" && !rt) redirect("/app?erro=sem-permissao");
  return { usuario, rt };
}


export async function treinoCatalogo() {
  return (await supabaseServidor()).schema("treino");
}

/** URL pública da mídia de um exercício (bucket público "exercicios"). */
export function urlMidia(path: string | null | undefined): string | null {
  if (!path) return null;
  // Arquivos do próprio app (pasta public), como as animações feitas pelo Meu Shape
  if (path.startsWith("/")) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/exercicios/${path}`;
}

export async function engajamento() {
  return (await supabaseServidor()).schema("engajamento");
}

export async function loja() {
  return (await supabaseServidor()).schema("loja");
}
