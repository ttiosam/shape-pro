/** Regras de exibição do Início (os números vêm do banco, engajamento.meu_painel). */

export interface Painel {
  hoje: string;
  xp: number;
  nivel: string;
  niveis: { nome: string; xp: number }[];
  saldo: number;
  meta_semanal: number;
  treinos_semana: number;
  semanas_seguidas: number;
  dias_treinados: string[];
  total_treinos: number;
  desafios_concluidos: number;
  tem_anamnese: boolean;
  tem_avaliacao: boolean;
}

const SIGLAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Os 7 dias da semana (segunda a domingo) de `hoje`, com treino feito ou não. */
export function semanaAtual(hoje: string, treinados: string[]) {
  const diaSemana = (new Date(`${hoje}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  const segunda = somarDias(hoje, -diaSemana);
  const feitos = new Set(treinados);
  return SIGLAS.map((sigla, i) => {
    const data = somarDias(segunda, i);
    return { data, dia: Number(data.slice(8, 10)), sigla, hoje: data === hoje, feito: feitos.has(data), futuro: data > hoje };
  });
}

export interface Passo {
  chave: string;
  titulo: string;
  feito: boolean;
  acao: { texto: string; href: string };
}

/** Lista "Seu começo": o primeiro passo não feito vira o botão principal. */
export function passosDoComeco(p: { tem_foto: boolean; tem_anamnese: boolean; tem_avaliacao: boolean; tem_treino: boolean }): Passo[] {
  return [
    { chave: "conta", titulo: "Conta criada", feito: true, acao: { texto: "", href: "/app" } },
    { chave: "foto", titulo: "Foto de perfil", feito: p.tem_foto, acao: { texto: "Adicionar minha foto", href: "/app/perfil" } },
    {
      chave: "anamnese",
      titulo: "Anamnese (questionário de saúde)",
      feito: p.tem_anamnese,
      acao: { texto: "Responder a anamnese (5 min)", href: "/app/anamneses" },
    },
    {
      chave: "avaliacao",
      titulo: "Avaliação física na loja",
      feito: p.tem_avaliacao,
      acao: { texto: "Agendar minha avaliação", href: "/app/agenda" },
    },
    { chave: "treino", titulo: "Primeiro treino no app", feito: p.tem_treino, acao: { texto: "Ver meu treino", href: "/app/treino" } },
  ];
}

/** Frase de incentivo conforme a semana. */
export function fraseDaSemana(treinos: number, meta: number, semanas: number): string {
  if (treinos >= meta) return semanas > 1 ? `Meta batida! ${semanas} semanas seguidas.` : "Meta da semana batida!";
  const falta = meta - treinos;
  const quanto = falta === 1 ? "Falta 1 treino" : `Faltam ${falta} treinos`;
  return semanas > 0 ? `${quanto} para manter a sequência.` : `${quanto} para bater a meta da semana.`;
}

export function saudacao(hora: number): string {
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}
