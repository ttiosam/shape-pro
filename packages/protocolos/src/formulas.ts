/**
 * Fórmulas do Anexo A.5. Cada uma também existe como expressão de dados em
 * `catalogo.ts` (é a versão gravada no banco); estas funções tipadas servem ao
 * app e aos testes, e os testes conferem que as duas versões dão o mesmo
 * resultado.
 */

export type Sexo = "masculino" | "feminino";

const arred = (x: number, casas = 2) => Math.round(x * 10 ** casas) / 10 ** casas;

/** IMC = massa (kg) ÷ estatura (m)². Referência: OMS. */
export function imc(massaKg: number, estaturaCm: number): number {
  const m = estaturaCm / 100;
  return massaKg / (m * m);
}

/** Relação cintura-quadril. */
export function rcq(cinturaCm: number, quadrilCm: number): number {
  return cinturaCm / quadrilCm;
}

/** Relação cintura-estatura (mesma unidade). */
export function rce(cinturaCm: number, estaturaCm: number): number {
  return cinturaCm / estaturaCm;
}

/** Siri (1961): %G = (4,95 ÷ D − 4,50) × 100. */
export function siri(densidade: number): number {
  return (4.95 / densidade - 4.5) * 100;
}

/** Brozek et al. (1963): %G = (4,57 ÷ D − 4,142) × 100. */
export function brozek(densidade: number): number {
  return (4.57 / densidade - 4.142) * 100;
}

export interface ComposicaoMassas {
  massaGordaKg: number;
  massaMagraKg: number;
}

/** MG = massa × %G ÷ 100; MM = massa − MG. */
export function massas(massaKg: number, percentualGordura: number): ComposicaoMassas {
  const mg = (massaKg * percentualGordura) / 100;
  return { massaGordaKg: mg, massaMagraKg: massaKg - mg };
}

/** Peso estimado para a meta de %G: MM ÷ (1 − %G meta ÷ 100). */
export function pesoParaMeta(massaMagraKg: number, metaPercentualGordura: number): number {
  if (metaPercentualGordura <= 0 || metaPercentualGordura >= 100) {
    throw new RangeError("A meta de % de gordura deve estar entre 0 e 100");
  }
  return massaMagraKg / (1 - metaPercentualGordura / 100);
}

/** Cooper (1968): VO2máx = (distância em m − 504,9) ÷ 44,73. */
export function vo2Cooper(distanciaM: number): number {
  return (distanciaM - 504.9) / 44.73;
}

export const KG_PARA_LB = 2.2046226218;

/**
 * Rockport, Kline et al. (1987):
 * VO2 = 132,853 − 0,0769·peso(lb) − 0,3877·idade + 6,315·sexo − 3,2649·tempo(min) − 0,1565·FC final
 * sexo: 1 = homem, 0 = mulher.
 */
export function vo2Rockport(p: {
  massaKg: number;
  idade: number;
  sexo: Sexo;
  tempoMin: number;
  fcFinal: number;
}): number {
  return (
    132.853 -
    0.0769 * p.massaKg * KG_PARA_LB -
    0.3877 * p.idade +
    6.315 * (p.sexo === "masculino" ? 1 : 0) -
    3.2649 * p.tempoMin -
    0.1565 * p.fcFinal
  );
}

/** Brzycki (1993): 1RM = carga ÷ (1,0278 − 0,0278·reps). Válido até 10 repetições. */
export function umRmBrzycki(cargaKg: number, repeticoes: number): number {
  validarReps(repeticoes);
  return cargaKg / (1.0278 - 0.0278 * repeticoes);
}

/** Epley (1985): 1RM = carga × (1 + reps ÷ 30). Válido até 10 repetições. */
export function umRmEpley(cargaKg: number, repeticoes: number): number {
  validarReps(repeticoes);
  return cargaKg * (1 + repeticoes / 30);
}

function validarReps(reps: number) {
  if (!Number.isInteger(reps) || reps < 1 || reps > 10) {
    throw new RangeError("A estimativa de 1RM aceita de 1 a 10 repetições");
  }
}

/** Tanaka et al. (2001): FCmáx = 208 − 0,7·idade. */
export function fcMaxTanaka(idade: number): number {
  return 208 - 0.7 * idade;
}

/** Karvonen: FC alvo = FC repouso + % × (FC máx − FC repouso). `percentual` de 0 a 1. */
export function fcKarvonen(fcRepouso: number, fcMax: number, percentual: number): number {
  return fcRepouso + percentual * (fcMax - fcRepouso);
}

export interface ZonaTreino {
  zona: number;
  nome: string;
  de: number;
  ate: number;
  fcMin: number;
  fcMax: number;
}

/** Zonas padrão de treino por Karvonen (editáveis no cadastro). */
export const ZONAS_PADRAO: ReadonlyArray<Omit<ZonaTreino, "fcMin" | "fcMax">> = [
  { zona: 1, nome: "Recuperação", de: 0.5, ate: 0.6 },
  { zona: 2, nome: "Aeróbico leve", de: 0.6, ate: 0.7 },
  { zona: 3, nome: "Aeróbico moderado", de: 0.7, ate: 0.8 },
  { zona: 4, nome: "Limiar", de: 0.8, ate: 0.9 },
  { zona: 5, nome: "Máximo", de: 0.9, ate: 1.0 },
];

export function zonasKarvonen(
  fcRepouso: number,
  fcMax: number,
  zonas = ZONAS_PADRAO,
): ZonaTreino[] {
  return zonas.map((z) => ({
    ...z,
    fcMin: Math.round(fcKarvonen(fcRepouso, fcMax, z.de)),
    fcMax: Math.round(fcKarvonen(fcRepouso, fcMax, z.ate)),
  }));
}

/** Sayers et al. (1999): potência (W) = 60,7·salto(cm) + 45,3·massa(kg) − 2055. */
export function potenciaSayers(saltoCm: number, massaKg: number): number {
  return 60.7 * saltoCm + 45.3 * massaKg - 2055;
}

/** Pace (min/km) a partir de distância e tempo, e o inverso. */
export function paceMinPorKm(distanciaKm: number, tempoMin: number): number {
  if (distanciaKm <= 0) throw new RangeError("Distância deve ser positiva");
  return tempoMin / distanciaKm;
}

export function formatarPace(minPorKm: number): string {
  let min = Math.floor(minPorKm);
  let seg = Math.round((minPorKm - min) * 60);
  if (seg === 60) {
    min += 1;
    seg = 0;
  }
  return `${min}:${String(seg).padStart(2, "0")} /km`;
}

export function tempoParaDistancia(distanciaKm: number, paceMin: number): number {
  return distanciaKm * paceMin;
}

export { arred };
