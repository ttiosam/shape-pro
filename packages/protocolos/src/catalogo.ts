/**
 * Catálogo de testes da sessão guiada (Anexo A.3) e baterias por perfil (A.6).
 * Tudo aqui é dado: o seed do banco é gerado a partir deste arquivo, e o admin
 * ou o responsável técnico podem editar, desativar ou criar testes no banco.
 */

import type { FaixaValida, RegraResultado } from "./medidas";

export type TipoAvaliacao = "anamnese" | "morfologica" | "postural" | "neuromotora";

/** Blocos da sessão, na ordem correta. */
export const BLOCOS = [
  { numero: 1, nome: "Anamnese", tipo: "anamnese" },
  { numero: 2, nome: "Sinais de repouso", tipo: "morfologica" },
  { numero: 3, nome: "Antropometria", tipo: "morfologica" },
  { numero: 4, nome: "Composição corporal", tipo: "morfologica" },
  { numero: 5, nome: "Avaliação postural", tipo: "postural" },
  { numero: 6, nome: "Mobilidade e flexibilidade", tipo: "neuromotora" },
  { numero: 7, nome: "Força e resistência muscular", tipo: "neuromotora" },
  { numero: 8, nome: "Potência, velocidade e agilidade", tipo: "neuromotora" },
  { numero: 9, nome: "Capacidade cardiorrespiratória", tipo: "neuromotora" },
] as const satisfies readonly { numero: number; nome: string; tipo: TipoAvaliacao }[];

export interface CampoTeste {
  codigo: string;
  rotulo: string;
  unidade: string;
  faixa: FaixaValida;
  /** Medido nos dois lados (D/E). */
  lados?: boolean;
  tentativas: number;
  regra: RegraResultado;
  opcional?: boolean;
  casasDecimais?: number;
}

export interface FormulaDerivada {
  codigo: string;
  rotulo: string;
  unidade: string;
  /** Expressão na linguagem de `expressao.ts`; variáveis = códigos dos campos + idade, massa, estatura, sexo_masculino. */
  expressao: string;
  referencia: string;
}

export interface TesteCatalogo {
  codigo: string;
  nome: string;
  bloco: number;
  objetivo: string;
  materiais: string;
  instrucoes: string;
  campos: CampoTeste[];
  derivadas?: FormulaDerivada[];
  /** Teste máximo: bloqueado pelas travas de segurança. */
  maximo: boolean;
  /** Exige experiência de treino registrada (1RM). */
  exigeExperiencia?: boolean;
  /** Registrar Borg ao final. */
  borgAoFinal?: boolean;
  referencia?: string;
}

const c = (
  codigo: string,
  rotulo: string,
  unidade: string,
  min: number,
  max: number,
  extra: Partial<CampoTeste> = {},
): CampoTeste => ({ codigo, rotulo, unidade, faixa: { min, max }, tentativas: 1, regra: "unica", ...extra });

const perimetro = (codigo: string, rotulo: string, min: number, max: number, lados = false): CampoTeste =>
  c(`perimetro_${codigo}`, rotulo, "cm", min, max, { lados, casasDecimais: 1 });

const dobra = (codigo: string, rotulo: string): CampoTeste =>
  c(codigo, rotulo, "mm", 1, 80, { tentativas: 3, regra: "mediana", casasDecimais: 1, opcional: true });

export const TESTES: readonly TesteCatalogo[] = [
  // Bloco 2 — sinais de repouso
  {
    codigo: "sinais_repouso",
    nome: "Sinais de repouso",
    bloco: 2,
    objetivo: "Registrar FC e pressão arterial após 5 minutos sentado.",
    materiais: "Esfigmomanômetro, frequencímetro ou oxímetro",
    instrucoes: "Avaliado sentado por 5 minutos, pés apoiados, braço na altura do coração. Duas medidas de pressão com intervalo.",
    campos: [
      c("fc_repouso", "FC de repouso", "bpm", 30, 120),
      c("pas", "Pressão sistólica", "mmHg", 70, 250, { tentativas: 2, regra: "media" }),
      c("pad", "Pressão diastólica", "mmHg", 40, 150, { tentativas: 2, regra: "media" }),
      c("spo2", "Saturação de oxigênio", "%", 70, 100, { opcional: true }),
    ],
    maximo: false,
  },
  // Bloco 3 — antropometria
  {
    codigo: "antropometria",
    nome: "Antropometria",
    bloco: 3,
    objetivo: "Massa, estatura, perímetros e diâmetros ósseos.",
    materiais: "Balança, estadiômetro, fita métrica, paquímetro",
    instrucoes: "Medidas com roupa leve e sem calçados. Perímetros com fita sem comprimir a pele.",
    campos: [
      c("massa", "Massa corporal", "kg", 25, 350, { casasDecimais: 1 }),
      c("estatura", "Estatura", "cm", 100, 230, { casasDecimais: 1 }),
      c("envergadura", "Envergadura", "cm", 100, 250, { opcional: true }),
      perimetro("pescoco", "Pescoço", 20, 70),
      perimetro("ombros", "Ombros", 70, 180),
      perimetro("torax", "Tórax", 60, 180),
      perimetro("braco_relaxado", "Braço relaxado", 15, 70, true),
      perimetro("braco_contraido", "Braço contraído", 15, 75, true),
      perimetro("antebraco", "Antebraço", 15, 50, true),
      perimetro("cintura", "Cintura", 45, 200),
      perimetro("abdomen", "Abdômen", 45, 220),
      perimetro("quadril", "Quadril", 60, 200),
      perimetro("coxa_proximal", "Coxa proximal", 30, 110, true),
      perimetro("coxa_medial", "Coxa medial", 25, 100, true),
      perimetro("panturrilha", "Panturrilha", 20, 70, true),
      c("diametro_punho", "Diâmetro do punho", "cm", 3, 10, { opcional: true, casasDecimais: 1 }),
      c("diametro_cotovelo", "Diâmetro do cotovelo", "cm", 4, 12, { opcional: true, casasDecimais: 1 }),
      c("diametro_joelho", "Diâmetro do joelho", "cm", 6, 15, { opcional: true, casasDecimais: 1 }),
    ],
    derivadas: [
      { codigo: "imc", rotulo: "IMC", unidade: "kg/m²", expressao: "massa / (estatura/100)^2", referencia: "OMS" },
      { codigo: "rcq", rotulo: "Relação cintura-quadril", unidade: "", expressao: "perimetro_cintura / perimetro_quadril", referencia: "—" },
      { codigo: "rce", rotulo: "Relação cintura-estatura", unidade: "", expressao: "perimetro_cintura / estatura", referencia: "—" },
    ],
    maximo: false,
  },
  // Bloco 4 — composição corporal
  {
    codigo: "dobras_cutaneas",
    nome: "Dobras cutâneas",
    bloco: 4,
    objetivo: "Estimar o % de gordura por protocolos de dobras.",
    materiais: "Plicômetro",
    instrucoes: "Lado direito. Três medidas por ponto; o app usa a mediana e avisa quando a diferença passa de 2 mm.",
    campos: [
      dobra("triceps", "Tríceps"),
      dobra("biceps", "Bíceps"),
      dobra("subescapular", "Subescapular"),
      dobra("peitoral", "Peitoral"),
      dobra("axilar_media", "Axilar média"),
      dobra("suprailiaca", "Suprailíaca"),
      dobra("supraespinhal", "Supraespinhal"),
      dobra("abdominal", "Abdominal"),
      dobra("coxa", "Coxa"),
      dobra("panturrilha_medial", "Panturrilha medial"),
    ],
    maximo: false,
  },
  {
    codigo: "bioimpedancia",
    nome: "Bioimpedância",
    bloco: 4,
    objetivo: "Registrar os valores do aparelho de bioimpedância.",
    materiais: "Aparelho de bioimpedância",
    instrucoes: "Digite os valores exibidos pelo aparelho e informe o modelo. Não é comparado com dobras.",
    campos: [
      c("bia_percentual_gordura", "% de gordura", "%", 2, 70, { casasDecimais: 1 }),
      c("bia_massa_muscular", "Massa muscular", "kg", 10, 120, { casasDecimais: 1, opcional: true }),
      c("bia_agua", "Água corporal", "%", 30, 80, { casasDecimais: 1, opcional: true }),
      c("bia_gordura_visceral", "Gordura visceral", "nível", 1, 60, { opcional: true }),
      c("bia_tmb", "Taxa metabólica basal", "kcal", 600, 5000, { opcional: true }),
    ],
    maximo: false,
  },
  // Bloco 6 — mobilidade
  {
    codigo: "wells",
    nome: "Sentar e alcançar (banco de Wells)",
    bloco: 6,
    objetivo: "Flexibilidade de cadeia posterior.",
    materiais: "Banco de Wells",
    instrucoes: "Três tentativas; vale a melhor.",
    campos: [c("wells", "Alcance", "cm", -20, 60, { tentativas: 3, regra: "melhor_maior", casasDecimais: 1 })],
    maximo: false,
    referencia: "Wells & Dillon, 1952",
  },
  {
    codigo: "tornozelo_parede",
    nome: "Mobilidade de tornozelo (joelho na parede)",
    bloco: 6,
    objetivo: "Dorsiflexão do tornozelo.",
    materiais: "Fita métrica",
    instrucoes: "Distância máxima do hálux à parede com o joelho tocando a parede e o calcanhar no chão.",
    campos: [c("tornozelo_parede", "Distância", "cm", 0, 25, { lados: true, tentativas: 3, regra: "melhor_maior", casasDecimais: 1 })],
    maximo: false,
  },
  {
    codigo: "mobilidade_ombro",
    nome: "Mobilidade de ombro",
    bloco: 6,
    objetivo: "Mobilidade de ombro por alcance atrás das costas.",
    materiais: "Fita métrica",
    instrucoes: "Distância entre os punhos fechados atrás das costas (menor é melhor). Unidade e método a confirmar pelo responsável técnico.",
    campos: [c("mobilidade_ombro", "Distância entre punhos", "cm", 0, 60, { lados: true, tentativas: 2, regra: "melhor_menor", casasDecimais: 1 })],
    maximo: false,
  },
  {
    codigo: "fms",
    nome: "Functional Movement Screen",
    bloco: 6,
    objetivo: "Triagem de padrões de movimento (7 testes, 0 a 3).",
    materiais: "Kit FMS",
    instrucoes: "Nota de 0 a 3 por teste; total até 21. Opcional.",
    campos: [
      "agachamento_profundo",
      "passo_sobre_barreira",
      "afundo_em_linha",
      "mobilidade_ombro_fms",
      "elevacao_perna_estendida",
      "estabilidade_tronco_flexao",
      "estabilidade_rotacional",
    ].map((t) => c(`fms_${t}`, t.replace(/_/g, " "), "pontos", 0, 3, { opcional: true })),
    derivadas: [
      {
        codigo: "fms_total",
        rotulo: "FMS total",
        unidade: "pontos",
        expressao:
          "fms_agachamento_profundo + fms_passo_sobre_barreira + fms_afundo_em_linha + fms_mobilidade_ombro_fms + fms_elevacao_perna_estendida + fms_estabilidade_tronco_flexao + fms_estabilidade_rotacional",
        referencia: "Cook et al., 2006",
      },
    ],
    maximo: false,
  },
  // Bloco 7 — força e resistência
  {
    codigo: "preensao",
    nome: "Preensão manual",
    bloco: 7,
    objetivo: "Força de preensão.",
    materiais: "Dinamômetro",
    instrucoes: "Três tentativas por mão; vale a melhor.",
    campos: [c("preensao", "Força", "kgf", 0, 100, { lados: true, tentativas: 3, regra: "melhor_maior", casasDecimais: 1 })],
    maximo: false,
  },
  {
    codigo: "flexoes_1min",
    nome: "Flexões de braço em 1 minuto",
    bloco: 7,
    objetivo: "Resistência de membros superiores.",
    materiais: "Cronômetro",
    instrucoes: "Máximo de repetições corretas em 1 minuto. Registre se foi com joelhos apoiados.",
    campos: [
      c("flexoes_1min", "Repetições", "reps", 0, 150),
      c("flexoes_joelhos", "Joelhos apoiados (1 = sim)", "", 0, 1),
    ],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "abdominais_1min",
    nome: "Abdominais em 1 minuto",
    bloco: 7,
    objetivo: "Resistência abdominal.",
    materiais: "Cronômetro, colchonete",
    instrucoes: "Máximo de repetições corretas em 1 minuto.",
    campos: [c("abdominais_1min", "Repetições", "reps", 0, 100)],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "prancha",
    nome: "Prancha",
    bloco: 7,
    objetivo: "Resistência de core.",
    materiais: "Cronômetro",
    instrucoes: "Tempo máximo mantendo o alinhamento.",
    campos: [c("prancha", "Tempo", "s", 0, 900)],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "agachamento_livre",
    nome: "Agachamento livre",
    bloco: 7,
    objetivo: "Resistência de membros inferiores.",
    materiais: "Cronômetro",
    instrucoes: "Máximo de repetições corretas.",
    campos: [c("agachamento_livre", "Repetições", "reps", 0, 200)],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "rm_estimado",
    nome: "1RM estimado",
    bloco: 7,
    objetivo: "Estimar a carga máxima a partir de repetições submáximas.",
    materiais: "Equipamento do exercício escolhido",
    instrucoes: "Até 10 repetições até a falha técnica. Só para quem tem experiência de treino e sem bloqueio de segurança.",
    campos: [
      c("rm_carga", "Carga", "kg", 1, 500, { casasDecimais: 1 }),
      c("rm_reps", "Repetições", "reps", 1, 10),
    ],
    derivadas: [
      { codigo: "rm_brzycki", rotulo: "1RM (Brzycki)", unidade: "kg", expressao: "rm_carga / (1.0278 - 0.0278*rm_reps)", referencia: "Brzycki, 1993" },
      { codigo: "rm_epley", rotulo: "1RM (Epley)", unidade: "kg", expressao: "rm_carga * (1 + rm_reps/30)", referencia: "Epley, 1985" },
    ],
    maximo: true,
    exigeExperiencia: true,
    borgAoFinal: true,
  },
  // Bloco 8 — potência, velocidade, agilidade
  {
    codigo: "salto_vertical",
    nome: "Salto vertical com contramovimento",
    bloco: 8,
    objetivo: "Potência de membros inferiores.",
    materiais: "Tapete de contato, app ou fita na parede",
    instrucoes: "Três tentativas; vale a melhor.",
    campos: [c("salto_vertical", "Altura", "cm", 5, 120, { tentativas: 3, regra: "melhor_maior", casasDecimais: 1 })],
    derivadas: [
      { codigo: "potencia_sayers", rotulo: "Potência estimada", unidade: "W", expressao: "60.7*salto_vertical + 45.3*massa - 2055", referencia: "Sayers et al., 1999" },
    ],
    maximo: true,
  },
  {
    codigo: "salto_horizontal",
    nome: "Salto horizontal",
    bloco: 8,
    objetivo: "Potência de membros inferiores.",
    materiais: "Fita métrica",
    instrucoes: "Três tentativas; vale a melhor.",
    campos: [c("salto_horizontal", "Distância", "cm", 30, 400, { tentativas: 3, regra: "melhor_maior" })],
    maximo: true,
  },
  ...[10, 20, 30].map(
    (m): TesteCatalogo => ({
      codigo: `sprint_${m}m`,
      nome: `Corrida de ${m} m`,
      bloco: 8,
      objetivo: "Velocidade.",
      materiais: "Cronômetro ou fotocélula, cones",
      instrucoes: "Duas tentativas; vale a menor.",
      campos: [c(`sprint_${m}m`, "Tempo", "s", 1, m / 2, { tentativas: 2, regra: "melhor_menor", casasDecimais: 2 })],
      maximo: true,
    }),
  ),
  {
    codigo: "t_test",
    nome: "Agilidade: T-test",
    bloco: 8,
    objetivo: "Agilidade.",
    materiais: "Cones, cronômetro",
    instrucoes: "Duas tentativas; vale a menor.",
    campos: [c("t_test", "Tempo", "s", 7, 20, { tentativas: 2, regra: "melhor_menor", casasDecimais: 2 })],
    maximo: true,
  },
  {
    codigo: "illinois",
    nome: "Agilidade: Illinois",
    bloco: 8,
    objetivo: "Agilidade.",
    materiais: "Cones, cronômetro",
    instrucoes: "Duas tentativas; vale a menor.",
    campos: [c("illinois", "Tempo", "s", 12, 30, { tentativas: 2, regra: "melhor_menor", casasDecimais: 2 })],
    maximo: true,
  },
  {
    codigo: "y_balance",
    nome: "Equilíbrio: Y-balance",
    bloco: 8,
    objetivo: "Equilíbrio dinâmico.",
    materiais: "Kit Y-balance ou fitas",
    instrucoes: "Alcance anterior, posteromedial e posterolateral por perna. Opcional.",
    campos: [
      c("yb_anterior", "Anterior", "cm", 0, 150, { lados: true, tentativas: 3, regra: "melhor_maior", opcional: true }),
      c("yb_posteromedial", "Posteromedial", "cm", 0, 180, { lados: true, tentativas: 3, regra: "melhor_maior", opcional: true }),
      c("yb_posterolateral", "Posterolateral", "cm", 0, 180, { lados: true, tentativas: 3, regra: "melhor_maior", opcional: true }),
    ],
    maximo: false,
  },
  // Bloco 9 — cardiorrespiratória (sempre por último)
  {
    codigo: "cooper",
    nome: "Teste de Cooper (12 minutos)",
    bloco: 9,
    objetivo: "Estimar o VO2máx.",
    materiais: "Pista ou esteira, cronômetro",
    instrucoes: "Maior distância possível em 12 minutos.",
    campos: [c("cooper_distancia", "Distância", "m", 500, 5000)],
    derivadas: [
      { codigo: "vo2_cooper", rotulo: "VO2máx estimado", unidade: "ml/kg/min", expressao: "(cooper_distancia - 504.9) / 44.73", referencia: "Cooper, 1968" },
    ],
    maximo: true,
    borgAoFinal: true,
  },
  {
    codigo: "rockport",
    nome: "Caminhada de 1 milha (Rockport)",
    bloco: 9,
    objetivo: "Estimar o VO2máx em iniciantes.",
    materiais: "Pista de 1.609 m, cronômetro, frequencímetro",
    instrucoes: "Caminhar 1 milha o mais rápido possível; registrar tempo e FC ao final.",
    campos: [
      c("rockport_tempo", "Tempo", "min", 8, 40, { casasDecimais: 2 }),
      c("rockport_fc", "FC ao final", "bpm", 60, 220),
    ],
    derivadas: [
      {
        codigo: "vo2_rockport",
        rotulo: "VO2máx estimado",
        unidade: "ml/kg/min",
        expressao: "132.853 - 0.0769*(massa*2.2046226218) - 0.3877*idade + 6.315*sexo_masculino - 3.2649*rockport_tempo - 0.1565*rockport_fc",
        referencia: "Kline et al., 1987",
      },
    ],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "caminhada_6min",
    nome: "Caminhada de 6 minutos",
    bloco: 9,
    objetivo: "Capacidade funcional de idosos e destreinados.",
    materiais: "Corredor de 30 m, cones, cronômetro",
    instrucoes: "Maior distância caminhando em 6 minutos.",
    campos: [c("caminhada_6min", "Distância", "m", 50, 1000)],
    maximo: false,
    borgAoFinal: true,
  },
  {
    codigo: "vo2_exame",
    nome: "VO2máx de ergoespirometria",
    bloco: 9,
    objetivo: "Registrar o VO2máx medido em exame.",
    materiais: "Laudo do exame",
    instrucoes: "Digite o valor do laudo e anexe o documento.",
    campos: [c("vo2_exame", "VO2máx", "ml/kg/min", 10, 95, { casasDecimais: 1 })],
    maximo: false,
  },
  {
    codigo: "fc_maxima",
    nome: "FC máxima e zonas de treino",
    bloco: 9,
    objetivo: "Definir as zonas de treino por Karvonen.",
    materiais: "—",
    instrucoes: "Informe a FC máxima medida, se houver; sem ela, o app estima por Tanaka.",
    campos: [c("fc_max_medida", "FC máxima medida", "bpm", 100, 230, { opcional: true })],
    derivadas: [
      { codigo: "fc_max_estimada", rotulo: "FC máxima estimada", unidade: "bpm", expressao: "208 - 0.7*idade", referencia: "Tanaka et al., 2001" },
    ],
    maximo: false,
  },
  // Senior Fitness Test (Rikli & Jones)
  ...(
    [
      ["sft_levantar_sentar", "Levantar e sentar da cadeira em 30 s", "reps", 0, 50, "melhor_maior"],
      ["sft_flexao_cotovelo", "Flexão de cotovelo em 30 s", "reps", 0, 50, "melhor_maior"],
      ["sft_sentar_alcancar", "Sentar e alcançar na cadeira", "cm", -40, 40, "melhor_maior"],
      ["sft_alcancar_costas", "Alcançar atrás das costas", "cm", -50, 30, "melhor_maior"],
      ["sft_levantar_caminhar", "Levantar e caminhar 2,44 m", "s", 2, 30, "melhor_menor"],
    ] as const
  ).map(
    ([codigo, nome, unidade, min, max, regra]): TesteCatalogo => ({
      codigo,
      nome,
      bloco: codigo === "sft_levantar_caminhar" ? 8 : codigo.includes("alcan") ? 6 : 7,
      objetivo: "Senior Fitness Test.",
      materiais: "Cadeira, halter, fita métrica, cronômetro",
      instrucoes: "Conforme o protocolo de Rikli & Jones.",
      campos: [c(codigo, nome, unidade, min, max, { tentativas: regra === "melhor_menor" ? 2 : 1, regra })],
      maximo: false,
      referencia: "Rikli & Jones, 1999",
    }),
  ),
];

export function teste(codigo: string): TesteCatalogo {
  const t = TESTES.find((x) => x.codigo === codigo);
  if (!t) throw new Error(`Teste desconhecido: ${codigo}`);
  return t;
}

export interface Bateria {
  codigo: string;
  nome: string;
  /** Blocos 1 e 5 entram como formulário (anamnese e checklist postural). */
  blocos: number[];
  testes: string[];
  protocolosComposicao: string[];
  observacao?: string;
}

export const BATERIAS: readonly Bateria[] = [
  {
    codigo: "iniciante",
    nome: "Iniciante / saúde",
    blocos: [1, 2, 3, 4, 5, 6, 7, 9],
    testes: ["sinais_repouso", "antropometria", "dobras_cutaneas", "bioimpedancia", "wells", "preensao", "flexoes_1min", "abdominais_1min", "prancha", "rockport", "caminhada_6min"],
    protocolosComposicao: ["jp3"],
    observacao: "Composição por J&P 3 dobras ou bioimpedância; cardio por Rockport ou 6 minutos.",
  },
  {
    codigo: "hipertrofia",
    nome: "Hipertrofia / praticante",
    blocos: [1, 2, 3, 4, 5, 6, 7, 9],
    testes: ["sinais_repouso", "antropometria", "dobras_cutaneas", "wells", "tornozelo_parede", "mobilidade_ombro", "preensao", "flexoes_1min", "abdominais_1min", "prancha", "agachamento_livre", "rm_estimado", "cooper"],
    protocolosComposicao: ["jp7"],
  },
  {
    codigo: "corredor",
    nome: "Corredor / endurance",
    blocos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    testes: ["sinais_repouso", "antropometria", "dobras_cutaneas", "wells", "tornozelo_parede", "mobilidade_ombro", "prancha", "agachamento_livre", "salto_vertical", "cooper", "vo2_exame", "fc_maxima"],
    protocolosComposicao: ["jp3"],
    observacao: "Cardio por Cooper ou VO2 de exame, com zonas de treino.",
  },
  {
    codigo: "atleta_potencia",
    nome: "Atleta / esportes de potência",
    blocos: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    testes: ["sinais_repouso", "antropometria", "dobras_cutaneas", "wells", "tornozelo_parede", "mobilidade_ombro", "fms", "preensao", "flexoes_1min", "abdominais_1min", "prancha", "agachamento_livre", "rm_estimado", "salto_vertical", "salto_horizontal", "sprint_10m", "sprint_20m", "sprint_30m", "t_test", "illinois", "y_balance", "cooper", "fc_maxima"],
    protocolosComposicao: ["jp7"],
  },
  {
    codigo: "idoso",
    nome: "Idoso (60+)",
    blocos: [1, 2, 3, 5, 6, 7, 8, 9],
    testes: ["sinais_repouso", "antropometria", "sft_levantar_sentar", "sft_flexao_cotovelo", "sft_sentar_alcancar", "sft_alcancar_costas", "sft_levantar_caminhar", "caminhada_6min"],
    protocolosComposicao: [],
    observacao: "Senior Fitness Test (Rikli & Jones).",
  },
];
