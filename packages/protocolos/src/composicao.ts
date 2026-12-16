/**
 * Protocolos de composição corporal (Anexo A.10) cadastrados como dados.
 *
 * Status de cada protocolo:
 *  - "conferido_com_documento": equação idêntica à do Anexo A.5 do documento da SHAPE.
 *  - "aguardando_validacao_tecnica": equação transcrita da literatura; precisa
 *    ser conferida pelo responsável técnico com a publicação original antes de
 *    ser ativada. Protocolo sem equação (`expressao: null`) não calcula.
 *
 * Nenhum protocolo nasce ativo no banco: quem ativa é o responsável técnico.
 */

import { compilar } from "./expressao";
import { brozek, massas, siri, type Sexo } from "./formulas";

export type Dobra =
  | "triceps"
  | "biceps"
  | "subescapular"
  | "peitoral"
  | "axilar_media"
  | "suprailiaca"
  | "supraespinhal"
  | "abdominal"
  | "coxa"
  | "panturrilha_medial";

export const DOBRAS: Readonly<Record<Dobra, string>> = {
  triceps: "Tríceps",
  biceps: "Bíceps",
  subescapular: "Subescapular",
  peitoral: "Peitoral",
  axilar_media: "Axilar média",
  suprailiaca: "Suprailíaca",
  supraespinhal: "Supraespinhal",
  abdominal: "Abdominal",
  coxa: "Coxa",
  panturrilha_medial: "Panturrilha medial",
};

/** Medidas não-dobra que um protocolo pode pedir. */
export type MedidaGeral = "massa" | "estatura" | "idade" | "perimetro_abdomen" | "perimetro_quadril" | "perimetro_cintura";

export type Medida = Dobra | MedidaGeral;

const NOMES_MEDIDA_GERAL: Readonly<Record<MedidaGeral, string>> = {
  massa: "peso corporal",
  estatura: "altura",
  idade: "idade",
  perimetro_abdomen: "perímetro do abdômen",
  perimetro_quadril: "perímetro do quadril",
  perimetro_cintura: "perímetro da cintura",
};

/** Nome da medida para mensagens ao profissional. */
export function nomeMedida(m: string): string {
  return (DOBRAS as Record<string, string>)[m] ?? (NOMES_MEDIDA_GERAL as Record<string, string>)[m] ?? m;
}

/**
 * Pontos anatômicos das dobras: onde e como pinçar. Descrições padronizadas
 * (ACSM; ISAK para a supraespinhal), lado direito, dobra pinçada entre polegar e
 * indicador e o adipômetro a 1 cm dos dedos.
 */
export const PONTOS_ANATOMICOS: Readonly<Record<Dobra, { direcao: "vertical" | "oblíqua" | "diagonal"; local: string }>> = {
  triceps: {
    direcao: "vertical",
    local: "Face posterior do braço, no ponto médio entre o acrômio e o olécrano, com o braço relaxado ao lado do corpo.",
  },
  biceps: {
    direcao: "vertical",
    local: "Face anterior do braço, sobre o ventre do bíceps, na mesma altura da dobra do tríceps.",
  },
  subescapular: {
    direcao: "oblíqua",
    local: "1 a 2 cm abaixo do ângulo inferior da escápula, em diagonal (cerca de 45°) para baixo e para fora.",
  },
  peitoral: {
    direcao: "diagonal",
    local:
      "Entre a linha axilar anterior e o mamilo: a metade da distância nos homens e um terço dela (a partir da axila) nas mulheres.",
  },
  axilar_media: {
    direcao: "vertical",
    local: "Na linha axilar média, na altura do processo xifoide do esterno.",
  },
  suprailiaca: {
    direcao: "oblíqua",
    local: "Logo acima da crista ilíaca, na linha axilar anterior, seguindo a inclinação natural da crista.",
  },
  supraespinhal: {
    direcao: "oblíqua",
    local:
      "Cruzamento da linha que vai da espinha ilíaca anterossuperior à borda axilar anterior com a linha horizontal da crista ilíaca; dobra inclinada para dentro e para baixo (cerca de 45°).",
  },
  abdominal: {
    direcao: "vertical",
    local: "2 cm à direita da cicatriz umbilical.",
  },
  coxa: {
    direcao: "vertical",
    local: "Face anterior da coxa, no ponto médio entre a prega inguinal e a borda superior da patela, com o peso na outra perna.",
  },
  panturrilha_medial: {
    direcao: "vertical",
    local: "Face medial da perna, na altura da maior circunferência da panturrilha, com o pé apoiado e o joelho a 90°.",
  },
};

export type StatusValidacao = "conferido_com_documento" | "aguardando_validacao_tecnica";

export interface VarianteProtocolo {
  sexo: Sexo;
  /** Faixa de idade para a qual a equação foi publicada (inclusiva). */
  idadeMin?: number;
  idadeMax?: number;
  /** Dobras somadas na variável S (quando houver). */
  dobrasSomadas: Dobra[];
  /** Outras medidas usadas diretamente. */
  outrasMedidas: MedidaGeral[];
  /** Expressão da densidade ou do %G. Null = ainda não transcrita. */
  expressao: string | null;
  /** Ressalva da literatura para esta variante (sai junto do resultado). */
  aviso?: string;
}

export interface ProtocoloComposicao {
  codigo: string;
  nome: string;
  metodo: "dobras" | "perimetros";
  /** O que a expressão devolve. */
  saida: "densidade" | "percentual_gordura";
  variantes: VarianteProtocolo[];
  populacao: string;
  referencia: string;
  status: StatusValidacao;
  observacao?: string;
  versao: number;
}

const J = (s: string) => s.replace(/\s+/g, " ").trim();

export const PROTOCOLOS_COMPOSICAO: readonly ProtocoloComposicao[] = [
  {
    codigo: "jp3",
    nome: "Jackson & Pollock, 3 dobras",
    metodo: "dobras",
    saida: "densidade",
    variantes: [
      {
        sexo: "masculino",
        idadeMin: 18,
        idadeMax: 61,
        dobrasSomadas: ["peitoral", "abdominal", "coxa"],
        outrasMedidas: ["idade"],
        expressao: J("1.10938 - 0.0008267*S + 0.0000016*S^2 - 0.0002574*idade"),
      },
      {
        sexo: "feminino",
        idadeMin: 18,
        idadeMax: 55,
        dobrasSomadas: ["triceps", "suprailiaca", "coxa"],
        outrasMedidas: ["idade"],
        expressao: J("1.0994921 - 0.0009929*S + 0.0000023*S^2 - 0.0001392*idade"),
      },
    ],
    populacao: "Adultos norte-americanos",
    referencia: "Jackson & Pollock, 1978 (homens); Jackson, Pollock & Ward, 1980 (mulheres)",
    status: "conferido_com_documento",
    versao: 1,
  },
  {
    codigo: "jp7",
    nome: "Jackson & Pollock, 7 dobras",
    metodo: "dobras",
    saida: "densidade",
    variantes: [
      {
        sexo: "masculino",
        idadeMin: 18,
        idadeMax: 61,
        dobrasSomadas: ["triceps", "subescapular", "peitoral", "axilar_media", "suprailiaca", "abdominal", "coxa"],
        outrasMedidas: ["idade"],
        expressao: J("1.112 - 0.00043499*S + 0.00000055*S^2 - 0.00028826*idade"),
      },
      {
        sexo: "feminino",
        idadeMin: 18,
        idadeMax: 55,
        dobrasSomadas: ["triceps", "subescapular", "peitoral", "axilar_media", "suprailiaca", "abdominal", "coxa"],
        outrasMedidas: ["idade"],
        expressao: J("1.097 - 0.00046971*S + 0.00000056*S^2 - 0.00012828*idade"),
      },
    ],
    populacao: "Adultos norte-americanos",
    referencia: "Jackson & Pollock, 1978 (homens); Jackson, Pollock & Ward, 1980 (mulheres)",
    status: "conferido_com_documento",
    versao: 1,
  },
  {
    codigo: "faulkner4",
    nome: "Faulkner, 4 dobras",
    metodo: "dobras",
    saida: "percentual_gordura",
    variantes: (["masculino", "feminino"] as const).map((sexo) => ({
      sexo,
      dobrasSomadas: ["triceps", "subescapular", "suprailiaca", "abdominal"] as Dobra[],
      outrasMedidas: [],
      expressao: "0.153*S + 5.783",
      ...(sexo === "feminino"
        ? {
            aviso:
              "Faulkner: a equação foi derivada de dados de homens (Yuhasz) e não há versão publicada para mulheres. " +
              "Prefira um protocolo validado para mulheres.",
          }
        : {}),
    })),
    populacao: "Adultos; muito usado em academias brasileiras",
    referencia: "Faulkner, J. A. Physiology of swimming and diving, 1968",
    status: "aguardando_validacao_tecnica",
    observacao:
      "Σ4 = tríceps, subescapular, supra-ilíaca e abdominal. Segundo Rev Bras Cineantropom Desempenho Hum " +
      "(periodicos.ufsc.br/index.php/rbcdh/article/view/4065), a equação vem de dados masculinos de Yuhasz; " +
      "usar em mulheres só com ressalva. Versão 2: aviso para mulheres.",
    versao: 2,
  },
  {
    codigo: "durnin_womersley4",
    nome: "Durnin & Womersley, 4 dobras",
    metodo: "dobras",
    saida: "densidade",
    variantes: [
      ...dw("masculino", [
        [17, 19, 1.162, 0.063],
        [20, 29, 1.1631, 0.0632],
        [30, 39, 1.1422, 0.0544],
        [40, 49, 1.162, 0.07],
        [50, 72, 1.1715, 0.0779],
      ]),
      ...dw("feminino", [
        [17, 19, 1.1549, 0.0678],
        [20, 29, 1.1599, 0.0717],
        [30, 39, 1.1423, 0.0632],
        [40, 49, 1.1333, 0.0612],
        [50, 68, 1.1339, 0.0645],
      ]),
    ],
    populacao: "Adultos britânicos de 16 a 72 anos",
    referencia: "Durnin, J. V. & Womersley, J. Br J Nutr 32:77-97, 1974",
    status: "aguardando_validacao_tecnica",
    observacao: "Coeficientes por faixa etária; converter a densidade por Siri ou Brozek.",
    versao: 1,
  },
  {
    codigo: "yuhasz6",
    nome: "Yuhasz, 6 dobras",
    metodo: "dobras",
    saida: "percentual_gordura",
    variantes: [
      {
        sexo: "masculino",
        dobrasSomadas: ["triceps", "subescapular", "supraespinhal", "abdominal", "coxa", "panturrilha_medial"],
        outrasMedidas: [],
        expressao: "0.1051*S + 2.585",
      },
      {
        sexo: "feminino",
        dobrasSomadas: ["triceps", "subescapular", "supraespinhal", "abdominal", "coxa", "panturrilha_medial"],
        outrasMedidas: [],
        expressao: "0.1548*S + 3.580",
      },
    ],
    populacao: "Atletas",
    referencia: "Yuhasz, M. S. Physical fitness manual. University of Western Ontario, 1974; modificada por Carter, 1982",
    status: "aguardando_validacao_tecnica",
    observacao:
      "Σ6 = tríceps, subescapular, supraespinhal, abdominal, coxa anterior e panturrilha medial (forma de Carter, 1982, " +
      "conferida em Int J Morphol 37(4):1220, 2019). Versão 2: a versão 1 usava a supra-ilíaca no lugar da supraespinhal.",
    versao: 2,
  },
  {
    codigo: "petroski4",
    nome: "Petroski, 4 dobras",
    metodo: "dobras",
    saida: "densidade",
    variantes: [
      {
        sexo: "masculino",
        idadeMin: 18,
        idadeMax: 66,
        dobrasSomadas: ["subescapular", "triceps", "suprailiaca", "panturrilha_medial"],
        outrasMedidas: ["idade"],
        expressao: J("1.10726863 - 0.00081201*S + 0.00000212*S^2 - 0.00041761*idade"),
      },
      {
        sexo: "feminino",
        idadeMin: 18,
        idadeMax: 51,
        dobrasSomadas: ["subescapular", "triceps", "suprailiaca", "panturrilha_medial"],
        outrasMedidas: ["idade", "massa", "estatura"],
        expressao: J(
          "1.02902361 - 0.00067159*S + 0.00000242*S^2 - 0.00026073*idade - 0.00056009*massa + 0.00054649*estatura",
        ),
      },
    ],
    populacao: "Adultos brasileiros (Santa Catarina)",
    referencia: "Petroski, E. L. Tese de doutorado, UFSM, 1995",
    status: "aguardando_validacao_tecnica",
    observacao:
      "Homens: Σ4 = subescapular, tríceps, supra-ilíaca e panturrilha medial (coeficientes conferidos em Moreira et al., " +
      "PMC11918830, 2025). Mulheres: mesma Σ4, com idade, massa (kg) e estatura (cm); coeficientes e dobras conferidos " +
      "na tabela de equações de Petroski (1995) em Rev Bras Cineantropom Desempenho Hum " +
      "(periodicos.ufsc.br/index.php/rbcdh/article/view/3759). Versão 2: a versão 1 somava axilar média, supra-ilíaca, " +
      "coxa e panturrilha com os coeficientes desta equação, o que mistura duas equações diferentes.",
    versao: 2,
  },
  {
    codigo: "guedes3",
    nome: "Guedes, 3 dobras",
    metodo: "dobras",
    saida: "densidade",
    variantes: [
      {
        sexo: "masculino",
        dobrasSomadas: ["triceps", "suprailiaca", "abdominal"],
        outrasMedidas: [],
        expressao: "1.17136 - 0.06706*log10(S)",
      },
      {
        sexo: "feminino",
        dobrasSomadas: ["coxa", "suprailiaca", "subescapular"],
        outrasMedidas: [],
        expressao: "1.16650 - 0.07063*log10(S)",
      },
    ],
    populacao: "Universitários brasileiros",
    referencia: "Guedes, D. P. Dissertação de mestrado, UFSM, 1985; Guedes & Guedes, 1994",
    status: "aguardando_validacao_tecnica",
    versao: 1,
  },
  {
    codigo: "penroe_nelson_fisher",
    nome: "Penroe, Nelson & Fisher (perímetros)",
    metodo: "perimetros",
    saida: "percentual_gordura",
    variantes: (["masculino", "feminino"] as const).map((sexo) => ({
      sexo,
      dobrasSomadas: [] as Dobra[],
      outrasMedidas: ["perimetro_abdomen", "perimetro_quadril", "estatura", "massa"] as MedidaGeral[],
      expressao: null,
    })),
    populacao: "Adultos; sem plicômetro",
    referencia: "Penroe, Nelson & Fisher, 1985",
    status: "aguardando_validacao_tecnica",
    observacao: "Equações a transcrever da publicação original pelo responsável técnico.",
    versao: 1,
  },
  {
    codigo: "weltman",
    nome: "Weltman (perímetro abdominal)",
    metodo: "perimetros",
    saida: "percentual_gordura",
    variantes: [
      {
        sexo: "masculino",
        dobrasSomadas: [],
        outrasMedidas: ["perimetro_abdomen", "massa"],
        expressao: "0.31457*perimetro_abdomen - 0.10969*massa + 10.8336",
      },
      {
        sexo: "feminino",
        dobrasSomadas: [],
        outrasMedidas: ["perimetro_abdomen", "estatura", "massa"],
        expressao: "0.11077*perimetro_abdomen - 0.17666*estatura + 0.14354*massa + 51.03301",
      },
    ],
    populacao: "Adultos com obesidade",
    referencia: "Weltman et al., 1987 (homens); Weltman et al., 1988 (mulheres)",
    status: "aguardando_validacao_tecnica",
    observacao: "Perímetro abdominal médio em cm, estatura em cm, massa em kg.",
    versao: 1,
  },
];

function dw(sexo: Sexo, faixas: [number, number, number, number][]): VarianteProtocolo[] {
  return faixas.map(([idadeMin, idadeMax, c, m]) => ({
    sexo,
    idadeMin,
    idadeMax,
    dobrasSomadas: ["biceps", "triceps", "subescapular", "suprailiaca"],
    outrasMedidas: [],
    expressao: `${c} - ${m}*log10(S)`,
  }));
}

export type Conversao = "siri" | "brozek";

export interface EntradaComposicao {
  sexo: Sexo;
  idade: number;
  massa: number;
  estatura: number;
  /** Dobras já consolidadas (mediana), em mm. */
  dobras?: Partial<Record<Dobra, number>>;
  perimetro_abdomen?: number;
  perimetro_quadril?: number;
  perimetro_cintura?: number;
}

export interface ResultadoComposicao {
  protocolo: string;
  versao: number;
  expressao: string;
  conversao: Conversao | null;
  soma: number | null;
  densidade: number | null;
  percentualGordura: number;
  massaGordaKg: number;
  massaMagraKg: number;
  avisos: string[];
}

export class ErroProtocolo extends Error {
  constructor(mensagem: string, readonly faltando: string[] = []) {
    super(mensagem);
    this.name = "ErroProtocolo";
  }
}

export function protocolo(codigo: string): ProtocoloComposicao {
  const p = PROTOCOLOS_COMPOSICAO.find((x) => x.codigo === codigo);
  if (!p) throw new ErroProtocolo(`Protocolo desconhecido: ${codigo}`);
  return p;
}

/** Escolhe a variante pelo sexo e pela idade; se a idade estiver fora, usa a mais próxima e avisa. */
export function escolherVariante(
  p: ProtocoloComposicao,
  sexo: Sexo,
  idade: number,
): { variante: VarianteProtocolo; avisos: string[] } {
  const doSexo = p.variantes.filter((v) => v.sexo === sexo);
  if (doSexo.length === 0) throw new ErroProtocolo(`${p.nome} não tem equação para o sexo ${sexo}`);
  const dentro = doSexo.find(
    (v) => (v.idadeMin ?? -Infinity) <= idade && idade <= (v.idadeMax ?? Infinity),
  );
  if (dentro) return { variante: dentro, avisos: dentro.aviso ? [dentro.aviso] : [] };
  const distancia = (v: VarianteProtocolo) =>
    idade < (v.idadeMin ?? -Infinity) ? v.idadeMin! - idade : idade - (v.idadeMax ?? Infinity);
  const maisProxima = [...doSexo].sort((a, b) => distancia(a) - distancia(b))[0]!;
  const min = Math.min(...doSexo.map((v) => v.idadeMin ?? -Infinity));
  const max = Math.max(...doSexo.map((v) => v.idadeMax ?? Infinity));
  return {
    variante: maisProxima,
    avisos: [
      `Idade (${idade} anos) fora da faixa em que ${p.nome} foi validado (${min} a ${max} anos). Interprete com cautela.`,
      ...(maisProxima.aviso ? [maisProxima.aviso] : []),
    ],
  };
}

/** Medidas que o protocolo pede para um sexo (e idade, quando a faixa muda as medidas). */
export function medidasExigidas(p: ProtocoloComposicao, sexo: Sexo, idade: number): Medida[] {
  const { variante } = escolherVariante(p, sexo, idade);
  return [...variante.dobrasSomadas, ...variante.outrasMedidas];
}

/**
 * Medidas para aplicar vários protocolos na mesma avaliação: as comuns
 * aparecem uma vez só.
 */
export function medidasParaVarios(codigos: readonly string[], sexo: Sexo, idade: number): Medida[] {
  const todas = new Set<Medida>();
  for (const c of codigos) for (const m of medidasExigidas(protocolo(c), sexo, idade)) todas.add(m);
  return [...todas];
}

export function calcularComposicao(
  p: ProtocoloComposicao,
  entrada: EntradaComposicao,
  conversao: Conversao = "siri",
): ResultadoComposicao {
  const { variante, avisos } = escolherVariante(p, entrada.sexo, entrada.idade);
  if (!variante.expressao) {
    throw new ErroProtocolo(`${p.nome}: equação ainda não cadastrada pelo responsável técnico`);
  }
  const faltando: string[] = [];
  let soma: number | null = null;
  if (variante.dobrasSomadas.length) {
    soma = 0;
    for (const d of variante.dobrasSomadas) {
      const v = entrada.dobras?.[d];
      if (v == null) faltando.push(d);
      else soma += v;
    }
  }
  const vars: Record<string, number> = {
    idade: entrada.idade,
    massa: entrada.massa,
    estatura: entrada.estatura,
    sexo_masculino: entrada.sexo === "masculino" ? 1 : 0,
  };
  for (const m of variante.outrasMedidas) {
    const v = (entrada as unknown as Record<string, number | undefined>)[m];
    if (v == null) faltando.push(m);
    else vars[m] = v;
  }
  if (faltando.length) {
    throw new ErroProtocolo(
      `${p.nome}: faltam medidas (${faltando.join(", ")}). Preencha: ${faltando.map(nomeMedida).join(", ")}.`,
      faltando,
    );
  }
  if (soma != null) vars.S = soma;

  const valor = compilar(variante.expressao).avaliar(vars);
  let densidade: number | null = null;
  let pg: number;
  if (p.saida === "densidade") {
    densidade = valor;
    pg = conversao === "brozek" ? brozek(valor) : siri(valor);
  } else {
    pg = valor;
  }
  if (pg < 2 || pg > 60) {
    avisos.push(`% de gordura calculado (${pg.toFixed(1)}%) fora do esperado. Confira as medidas.`);
  }
  const { massaGordaKg, massaMagraKg } = massas(entrada.massa, pg);
  return {
    protocolo: p.codigo,
    versao: p.versao,
    expressao: variante.expressao,
    conversao: p.saida === "densidade" ? conversao : null,
    soma,
    densidade,
    percentualGordura: pg,
    massaGordaKg,
    massaMagraKg,
    avisos,
  };
}

/** Aplica vários protocolos na mesma avaliação; resultados lado a lado. */
export function calcularVarios(
  codigos: readonly string[],
  entrada: EntradaComposicao,
  conversao: Conversao = "siri",
): { codigo: string; resultado?: ResultadoComposicao; erro?: string }[] {
  return codigos.map((codigo) => {
    try {
      return { codigo, resultado: calcularComposicao(protocolo(codigo), entrada, conversao) };
    } catch (e) {
      return { codigo, erro: (e as Error).message };
    }
  });
}
