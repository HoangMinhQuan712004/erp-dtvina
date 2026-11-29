/**
 * The formula of a "Calculated Amount" row (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.3; ERPNext
 * `FormulaCalculator`, financial_report_engine.py:1320, and `CalculationFormulaValidator`, financial_report_validation.py:314).
 * Names are the reference codes of other rows; the operators are `+ - * /` and brackets; the functions are {@link FUNCTIONS}. This is
 * a parser of its own, not an evaluator of code: nothing but numbers, names, those operators and those functions is accepted (no
 * attribute, string, call of another name, assignment or lambda), so a formula saved by a user cannot run anything.
 * Dividing by zero is an error that names the row, not a zero.
 */
export const FUNCTIONS = [
  'abs',
  'round',
  'min',
  'max',
  'sum',
  'sqrt',
  'pow',
  'ceil',
  'floor',
] as const;
const FUNCTION_SET: ReadonlySet<string> = new Set(FUNCTIONS);

/** Python's keywords: `_validate_reference_codes` refuses a reference code that is one (they could not be used in a formula). */
export const RESERVED_WORDS: ReadonlySet<string> = new Set([
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
  ...FUNCTIONS,
]);

export const REFERENCE_CODE = /^[A-Za-z][A-Za-z0-9_]*$/;

export class FormulaError extends Error {
  constructor(
    readonly reason: 'syntax' | 'name' | 'divideByZero' | 'arguments',
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

type Node =
  | { t: 'num'; v: number }
  | { t: 'ref'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { t: 'call'; fn: string; args: Node[] };

type Token =
  { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenize(source: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  while (at < source.length) {
    const ch = source[at];
    if (/\s/.test(ch)) {
      at += 1;
    } else if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(at));
      if (!m) throw new FormulaError('syntax', `Unexpected "${ch}".`, ch);
      out.push({ k: 'num', v: Number(m[0]) });
      at += m[0].length;
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(at))!;
      out.push({ k: 'id', v: m[0] });
      at += m[0].length;
    } else if ('+-*/(),'.includes(ch)) {
      out.push({ k: 'op', v: ch });
      at += 1;
    } else {
      // `:=`, a dot, a quote, `lambda` as a word: none of them is in this grammar.
      throw new FormulaError('syntax', `Unexpected "${ch}".`, ch);
    }
  }
  return out;
}

export function parseFormula(source: string): Node {
  const tokens = tokenize(source);
  let at = 0;
  const peek = (): Token | undefined => tokens[at];
  const eat = (value: string): boolean => {
    const next = peek();
    if (next?.k === 'op' && next.v === value) {
      at += 1;
      return true;
    }
    return false;
  };
  const expression = (): Node => {
    let left = term();
    for (;;) {
      if (eat('+')) left = { t: 'bin', op: '+', a: left, b: term() };
      else if (eat('-')) left = { t: 'bin', op: '-', a: left, b: term() };
      else return left;
    }
  };
  const term = (): Node => {
    let left = unary();
    for (;;) {
      if (eat('*')) left = { t: 'bin', op: '*', a: left, b: unary() };
      else if (eat('/')) left = { t: 'bin', op: '/', a: left, b: unary() };
      else return left;
    }
  };
  const unary = (): Node => {
    if (eat('-')) return { t: 'neg', a: unary() };
    if (eat('+')) return unary();
    return primary();
  };
  const primary = (): Node => {
    const next = peek();
    if (!next) throw new FormulaError('syntax', 'The formula ends too soon.');
    if (next.k === 'num') {
      at += 1;
      return { t: 'num', v: next.v };
    }
    if (next.k === 'id') {
      at += 1;
      if (eat('(')) {
        if (!FUNCTION_SET.has(next.v))
          throw new FormulaError(
            'name',
            `${next.v} is not a function the formula may call.`,
            next.v,
          );
        const args: Node[] = [];
        if (!eat(')')) {
          do args.push(expression());
          while (eat(','));
          if (!eat(')')) throw new FormulaError('syntax', 'Missing ")".');
        }
        return { t: 'call', fn: next.v, args };
      }
      if (RESERVED_WORDS.has(next.v))
        throw new FormulaError('name', `${next.v} is a reserved word.`, next.v);
      return { t: 'ref', name: next.v };
    }
    if (eat('(')) {
      const inner = expression();
      if (!eat(')')) throw new FormulaError('syntax', 'Missing ")".');
      return inner;
    }
    throw new FormulaError('syntax', `Unexpected "${next.v}".`, String(next.v));
  };
  const tree = expression();
  if (at < tokens.length)
    throw new FormulaError(
      'syntax',
      `Unexpected "${String((tokens[at] as { v: unknown }).v)}".`,
    );
  return tree;
}

/** The names a formula reads. */
export function referencesOf(source: string): string[] {
  const found = new Set<string>();
  const visit = (node: Node): void => {
    if (node.t === 'ref') found.add(node.name);
    else if (node.t === 'neg') visit(node.a);
    else if (node.t === 'bin') {
      visit(node.a);
      visit(node.b);
    } else if (node.t === 'call') node.args.forEach(visit);
  };
  visit(parseFormula(source));
  return [...found];
}

const CALLS: Readonly<Record<string, (args: number[]) => number>> = {
  abs: ([a]) => Math.abs(a),
  round: ([a, digits]) => {
    const f = 10 ** (digits ?? 0);
    return Math.round(a * f) / f;
  },
  min: (args) => Math.min(...args),
  max: (args) => Math.max(...args),
  sum: (args) => args.reduce((s, v) => s + v, 0),
  sqrt: ([a]) => Math.sqrt(a),
  pow: ([a, b]) => a ** b,
  ceil: ([a]) => Math.ceil(a),
  floor: ([a]) => Math.floor(a),
};

/** `values` maps a reference code to its number in the period being computed; a missing name is a {@link FormulaError}. */
export function evaluateFormula(
  source: string,
  values: ReadonlyMap<string, number>,
): number {
  const run = (node: Node): number => {
    switch (node.t) {
      case 'num':
        return node.v;
      case 'ref': {
        const value = values.get(node.name);
        if (value === undefined)
          throw new FormulaError(
            'name',
            `${node.name} is not a row of the template.`,
            node.name,
          );
        return value;
      }
      case 'neg':
        return -run(node.a);
      case 'bin': {
        const a = run(node.a);
        const b = run(node.b);
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (b === 0)
          throw new FormulaError(
            'divideByZero',
            'Division by zero.',
            node.b.t === 'ref' ? node.b.name : undefined,
          );
        return a / b;
      }
      case 'call': {
        const args = node.args.map(run);
        if (!args.length)
          throw new FormulaError('arguments', `${node.fn} needs a value.`);
        return CALLS[node.fn](args);
      }
    }
  };
  return run(parseFormula(source));
}
