/**
 * Avaliação postural (bloco 5): vistas, achados comuns por vista e graus.
 * É uma lista de apoio para marcar rápido; o profissional pode escrever
 * achados livres. Nada aqui gera diagnóstico.
 */

export type Vista = "anterior" | "posterior" | "lateral_direita" | "lateral_esquerda";
export type Grau = "leve" | "moderado" | "acentuado";

export const VISTAS: readonly { codigo: Vista; nome: string; orientacao: string }[] = [
  { codigo: "anterior", nome: "Anterior", orientacao: "De frente, pés afastados na largura do quadril, braços ao lado do corpo." },
  { codigo: "posterior", nome: "Posterior", orientacao: "De costas, mesma posição dos pés." },
  { codigo: "lateral_direita", nome: "Lateral direita", orientacao: "Perfil direito voltado para a câmera, olhar à frente." },
  { codigo: "lateral_esquerda", nome: "Lateral esquerda", orientacao: "Perfil esquerdo voltado para a câmera, olhar à frente." },
];

export const GRAUS: readonly Grau[] = ["leve", "moderado", "acentuado"];

export interface AchadoSugerido {
  regiao: string;
  desvio: string;
}

const a = (regiao: string, ...desvios: string[]): AchadoSugerido[] => desvios.map((desvio) => ({ regiao, desvio }));

export const ACHADOS_POR_VISTA: Record<Vista, readonly AchadoSugerido[]> = {
  anterior: [
    ...a("Cabeça", "Inclinação lateral", "Rotação"),
    ...a("Ombros", "Ombro direito elevado", "Ombro esquerdo elevado"),
    ...a("Pelve", "Desnível de crista ilíaca"),
    ...a("Joelhos", "Valgo", "Varo", "Patela convergente", "Patela divergente"),
    ...a("Pés", "Pé plano", "Pé cavo", "Hálux valgo"),
  ],
  posterior: [
    ...a("Ombros", "Escápula alada", "Escápula abduzida", "Assimetria de escápulas"),
    ...a("Coluna", "Desvio lateral (escoliose aparente)"),
    ...a("Pelve", "Desnível de pelve"),
    ...a("Joelhos", "Assimetria de pregas poplíteas"),
    ...a("Pés", "Calcâneo valgo", "Calcâneo varo"),
  ],
  lateral_direita: [
    ...a("Cabeça", "Anteriorização"),
    ...a("Ombros", "Protração"),
    ...a("Coluna", "Hipercifose torácica", "Hiperlordose lombar", "Retificação lombar"),
    ...a("Pelve", "Anteversão", "Retroversão"),
    ...a("Joelhos", "Hiperextensão (recurvato)", "Flexo"),
  ],
  lateral_esquerda: [
    ...a("Cabeça", "Anteriorização"),
    ...a("Ombros", "Protração"),
    ...a("Coluna", "Hipercifose torácica", "Hiperlordose lombar", "Retificação lombar"),
    ...a("Pelve", "Anteversão", "Retroversão"),
    ...a("Joelhos", "Hiperextensão (recurvato)", "Flexo"),
  ],
};

export interface AchadoPostural {
  vista: Vista;
  regiao: string;
  desvio: string;
  grau: Grau;
  obs?: string;
}

/** Escala de Borg CR10 (percepção de esforço). */
export const ESCALA_BORG: readonly { valor: number; rotulo: string }[] = [
  { valor: 0, rotulo: "Repouso" },
  { valor: 1, rotulo: "Muito, muito fácil" },
  { valor: 2, rotulo: "Fácil" },
  { valor: 3, rotulo: "Moderado" },
  { valor: 4, rotulo: "Um pouco difícil" },
  { valor: 5, rotulo: "Difícil" },
  { valor: 6, rotulo: "Difícil" },
  { valor: 7, rotulo: "Muito difícil" },
  { valor: 8, rotulo: "Muito difícil" },
  { valor: 9, rotulo: "Muito, muito difícil" },
  { valor: 10, rotulo: "Máximo" },
];

/**
 * Duração dos testes cronometrados (segundos). Testes fora desta lista usam o
 * cronômetro progressivo (tempo livre: prancha, sprints, agilidade, Rockport).
 */
export const DURACAO_CRONOMETRO: Readonly<Record<string, number>> = {
  flexoes_1min: 60,
  abdominais_1min: 60,
  cooper: 12 * 60,
  caminhada_6min: 6 * 60,
  sft_levantar_sentar: 30,
  sft_flexao_cotovelo: 30,
};
