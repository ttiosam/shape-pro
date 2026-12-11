/**
 * Linguagem de fórmulas dos protocolos.
 *
 * As fórmulas ficam gravadas no banco como texto e são avaliadas aqui, sem
 * `eval`: um analisador próprio aceita só números, variáveis, operadores
 * aritméticos e de comparação, parênteses e uma lista fechada de funções.
 *
 * Exemplos:
 *   1.10938 - 0.0008267*S + 0.0000016*S^2 - 0.0002574*idade
 *   se(sexo_masculino, 0.1051*S + 2.585, 0.1548*S + 3.580)
 */

export type Variaveis = Readonly<Record<string, number>>;

type No =
  | { t: "num"; v: number }
  | { t: "var"; nome: string }
  | { t: "un"; op: "-" | "+" | "!"; a: No }
  | { t: "bin"; op: string; a: No; b: No }
  | { t: "cond"; c: No; a: No; b: No }
  | { t: "fn"; nome: string; args: No[] };

export class ErroExpressao extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroExpressao";
  }
}

const FUNCOES: Record<string, { aridade: [number, number]; f: (...a: number[]) => number }> = {
  log10: { aridade: [1, 1], f: Math.log10 },
  ln: { aridade: [1, 1], f: Math.log },
  sqrt: { aridade: [1, 1], f: Math.sqrt },
  abs: { aridade: [1, 1], f: Math.abs },
  pow: { aridade: [2, 2], f: Math.pow },
  min: { aridade: [1, 32], f: Math.min },
  max: { aridade: [1, 32], f: Math.max },
  round: { aridade: [1, 2], f: (x, casas = 0) => Math.round(x * 10 ** casas) / 10 ** casas },
};

type Token =
  | { k: "num"; v: number; p: number }
  | { k: "id"; v: string; p: number }
  | { k: "op"; v: string; p: number };

const OPERADORES = ["<=", ">=", "==", "!=", "&&", "||", "+", "-", "*", "/", "^", "(", ")", ",", "<", ">", "?", ":", "!"];

function tokenizar(fonte: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < fonte.length) {
    const c = fonte[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(fonte.slice(i));
      if (!m) throw new ErroExpressao(`Número inválido na posição ${i}`);
      tokens.push({ k: "num", v: Number(m[0]), p: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(fonte.slice(i))!;
      tokens.push({ k: "id", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    const op = OPERADORES.find((o) => fonte.startsWith(o, i));
    if (!op) throw new ErroExpressao(`Caractere inesperado "${c}" na posição ${i}`);
    tokens.push({ k: "op", v: op, p: i });
    i += op.length;
  }
  return tokens;
}

// Precedência (maior liga mais forte). ^ é associativo à direita.
const PRECEDENCIA: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  ">": 4,
  "<=": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "^": 8,
};

class Analisador {
  private i = 0;
  constructor(private readonly tokens: Token[]) {}

  analisar(): No {
    const no = this.expressao();
    const resto = this.tokens[this.i];
    if (resto) throw new ErroExpressao(`Sobrou "${String(resto.v)}" na posição ${resto.p}`);
    return no;
  }

  private espiar(): Token | undefined {
    return this.tokens[this.i];
  }

  private consumirOp(op: string) {
    const t = this.tokens[this.i];
    if (!t || t.k !== "op" || t.v !== op) {
      throw new ErroExpressao(`Esperado "${op}"${t ? ` na posição ${t.p}` : " no fim"}`);
    }
    this.i++;
  }

  private expressao(): No {
    const c = this.binario(0);
    const t = this.espiar();
    if (t?.k === "op" && t.v === "?") {
      this.i++;
      const a = this.expressao();
      this.consumirOp(":");
      const b = this.expressao();
      return { t: "cond", c, a, b };
    }
    return c;
  }

  private binario(minimo: number): No {
    let esq = this.unario();
    for (;;) {
      const t = this.espiar();
      if (!t || t.k !== "op") break;
      const prec = PRECEDENCIA[t.v];
      if (prec === undefined || prec < minimo) break;
      this.i++;
      const proximo = t.v === "^" ? prec : prec + 1;
      const dir = this.binario(proximo);
      esq = { t: "bin", op: t.v, a: esq, b: dir };
    }
    return esq;
  }

  private unario(): No {
    const t = this.espiar();
    if (t?.k === "op" && (t.v === "-" || t.v === "+" || t.v === "!")) {
      this.i++;
      // -x^2 = -(x^2), como na matemática.
      return { t: "un", op: t.v, a: this.binario(7) };
    }
    return this.primario();
  }

  private primario(): No {
    const t = this.espiar();
    if (!t) throw new ErroExpressao("Expressão incompleta");
    this.i++;
    if (t.k === "num") return { t: "num", v: t.v };
    if (t.k === "id") {
      const prox = this.espiar();
      if (prox?.k === "op" && prox.v === "(") {
        this.i++;
        const args: No[] = [];
        if (!(this.espiar()?.k === "op" && this.espiar()?.v === ")")) {
          args.push(this.expressao());
          while (this.espiar()?.k === "op" && this.espiar()?.v === ",") {
            this.i++;
            args.push(this.expressao());
          }
        }
        this.consumirOp(")");
        if (t.v === "se") {
          if (args.length !== 3) throw new ErroExpressao("se(condição, se_verdadeiro, se_falso) recebe 3 argumentos");
          return { t: "cond", c: args[0]!, a: args[1]!, b: args[2]! };
        }
        const def = Object.hasOwn(FUNCOES, t.v) ? FUNCOES[t.v] : undefined;
        if (!def) throw new ErroExpressao(`Função desconhecida: ${t.v}`);
        if (args.length < def.aridade[0] || args.length > def.aridade[1]) {
          throw new ErroExpressao(`Número de argumentos inválido para ${t.v}`);
        }
        return { t: "fn", nome: t.v, args };
      }
      return { t: "var", nome: t.v };
    }
    if (t.v === "(") {
      const dentro = this.expressao();
      this.consumirOp(")");
      return dentro;
    }
    throw new ErroExpressao(`Token inesperado "${t.v}" na posição ${t.p}`);
  }
}

function avaliarNo(no: No, vars: Variaveis): number {
  switch (no.t) {
    case "num":
      return no.v;
    case "var": {
      const v = Object.hasOwn(vars, no.nome) ? vars[no.nome] : undefined;
      if (typeof v !== "number") throw new ErroExpressao(`Variável sem valor: ${no.nome}`);
      return v;
    }
    case "un": {
      const a = avaliarNo(no.a, vars);
      return no.op === "-" ? -a : no.op === "!" ? Number(!a) : a;
    }
    case "cond":
      return avaliarNo(no.c, vars) ? avaliarNo(no.a, vars) : avaliarNo(no.b, vars);
    case "fn":
      return FUNCOES[no.nome]!.f(...no.args.map((a) => avaliarNo(a, vars)));
    case "bin": {
      const a = avaliarNo(no.a, vars);
      const b = avaliarNo(no.b, vars);
      switch (no.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/":
          if (b === 0) throw new ErroExpressao("Divisão por zero");
          return a / b;
        case "^": return a ** b;
        case "<": return Number(a < b);
        case ">": return Number(a > b);
        case "<=": return Number(a <= b);
        case ">=": return Number(a >= b);
        case "==": return Number(a === b);
        case "!=": return Number(a !== b);
        case "&&": return Number(Boolean(a) && Boolean(b));
        case "||": return Number(Boolean(a) || Boolean(b));
      }
      throw new ErroExpressao(`Operador desconhecido: ${no.op}`);
    }
  }
}

function coletarVariaveis(no: No, saida: Set<string>): Set<string> {
  switch (no.t) {
    case "var": saida.add(no.nome); break;
    case "un": coletarVariaveis(no.a, saida); break;
    case "bin": coletarVariaveis(no.a, saida); coletarVariaveis(no.b, saida); break;
    case "cond": coletarVariaveis(no.c, saida); coletarVariaveis(no.a, saida); coletarVariaveis(no.b, saida); break;
    case "fn": no.args.forEach((a) => coletarVariaveis(a, saida)); break;
  }
  return saida;
}

export interface Formula {
  readonly fonte: string;
  avaliar(vars: Variaveis): number;
  /** Nomes das variáveis que a fórmula usa. */
  readonly variaveis: readonly string[];
}

const cache = new Map<string, Formula>();

/** Compila uma fórmula; lança ErroExpressao se o texto for inválido. */
export function compilar(fonte: string): Formula {
  const existente = cache.get(fonte);
  if (existente) return existente;
  const arvore = new Analisador(tokenizar(fonte)).analisar();
  const formula: Formula = {
    fonte,
    variaveis: [...coletarVariaveis(arvore, new Set())].sort(),
    avaliar(vars) {
      const r = avaliarNo(arvore, vars);
      if (!Number.isFinite(r)) throw new ErroExpressao(`Resultado não finito para "${fonte}"`);
      return r;
    },
  };
  cache.set(fonte, formula);
  return formula;
}

export function avaliar(fonte: string, vars: Variaveis): number {
  return compilar(fonte).avaliar(vars);
}
