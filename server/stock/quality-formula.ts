/**
 * The acceptance formula of a quality inspection reading (quality_inspection.py `set_status_based_on_acceptance_formula`, ERPNext runs it
 * with `frappe.safe_eval`). This one reads the same small language and never runs code: numbers, text in quotes, names, `+ - * / %`,
 * the comparisons `< <= > >= == !=` (chained as in Python: `70 < mean <= 90`), `in` and `not in` over a list or tuple, `and`, `or`, `not`,
 * brackets and `True`/`False`. The names are `reading_1` to `reading_10`, `mean` (numeric readings) and `reading_value` (a reading that
 * is not a number). Any other name is a {@link FormulaError} of kind `name`, any other mistake of kind `syntax`.
 */

export class FormulaError extends Error {
  constructor(
    readonly kind: 'name' | 'syntax',
    message: string,
  ) {
    super(message);
    this.name = 'FormulaError';
  }
}

type Value = number | string | boolean | readonly Value[];

type Token =
  | { readonly t: 'num'; readonly v: number }
  | { readonly t: 'str'; readonly v: string }
  | { readonly t: 'name'; readonly v: string }
  | { readonly t: 'op'; readonly v: string };

const OPERATORS = ['<=', '>=', '==', '!=', '<', '>', '+', '-', '*', '/', '%', '(', ')', '[', ']', ',', '='];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < source.length) {
    const ch = source[at];
    if (/\s/u.test(ch)) {
      at += 1;
      continue;
    }
    const number = /^(\d+(\.\d*)?|\.\d+)/u.exec(source.slice(at));
    if (number) {
      tokens.push({ t: 'num', v: Number(number[0]) });
      at += number[0].length;
      continue;
    }
    if (ch === "'" || ch === '"') {
      let end = at + 1;
      let text = '';
      while (end < source.length && source[end] !== ch) {
        text += source[end];
        end += 1;
      }
      if (end >= source.length) throw new FormulaError('syntax', 'Unclosed text');
      tokens.push({ t: 'str', v: text });
      at = end + 1;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z_0-9]*/u.exec(source.slice(at));
    if (name) {
      tokens.push({ t: 'name', v: name[0] });
      at += name[0].length;
      continue;
    }
    const op = OPERATORS.find((candidate) => source.startsWith(candidate, at));
    if (!op) throw new FormulaError('syntax', `Unexpected character ${ch}`);
    tokens.push({ t: 'op', v: op });
    at += op.length;
  }
  return tokens;
}

const isNumber = (value: Value): value is number => typeof value === 'number';

function compare(op: string, left: Value, right: Value): boolean {
  if (op === '==') return same(left, right);
  if (op === '!=') return !same(left, right);
  const bothNumbers = isNumber(left) && isNumber(right);
  const bothText = typeof left === 'string' && typeof right === 'string';
  if (!bothNumbers && !bothText) throw new FormulaError('syntax', 'Cannot compare these values');
  const a = left;
  const b = right;
  if (op === '<') return a < b;
  if (op === '<=') return a <= b;
  if (op === '>') return a > b;
  return a >= b;
}

function same(left: Value, right: Value): boolean {
  if (Array.isArray(left) && Array.isArray(right))
    return left.length === right.length && left.every((one: Value, index: number) => same(one, right[index] as Value));
  return left === right;
}

const truthy = (value: Value): boolean => (Array.isArray(value) ? value.length > 0 : Boolean(value));

class Parser {
  private at = 0;
  constructor(
    private readonly tokens: readonly Token[],
    private readonly scope: Readonly<Record<string, Value>>,
  ) {}

  run(): Value {
    const value = this.or();
    if (this.at < this.tokens.length) throw new FormulaError('syntax', 'Unexpected input');
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private word(text: string): boolean {
    const next = this.peek();
    return next?.t === 'name' && next.v === text;
  }

  private op(text: string): boolean {
    const next = this.peek();
    return next?.t === 'op' && next.v === text;
  }

  private or(): Value {
    let left = this.and();
    while (this.word('or')) {
      this.at += 1;
      const right = this.and();
      left = truthy(left) ? left : right;
    }
    return left;
  }

  private and(): Value {
    let left = this.not();
    while (this.word('and')) {
      this.at += 1;
      const right = this.not();
      left = truthy(left) ? right : left;
    }
    return left;
  }

  private not(): Value {
    if (this.word('not')) {
      this.at += 1;
      return !truthy(this.not());
    }
    return this.comparison();
  }

  private comparison(): Value {
    let left = this.sum();
    let result: boolean | undefined;
    for (;;) {
      const next = this.peek();
      let op: string | undefined;
      if (next?.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(next.v)) {
        op = next.v;
        this.at += 1;
      } else if (this.word('in')) {
        op = 'in';
        this.at += 1;
      } else if (this.word('not') && this.tokens[this.at + 1]?.t === 'name' && (this.tokens[this.at + 1] as { v: string }).v === 'in') {
        op = 'not in';
        this.at += 2;
      } else break;
      const right = this.sum();
      let one: boolean;
      if (op === 'in' || op === 'not in') {
        if (!Array.isArray(right)) throw new FormulaError('syntax', 'in needs a list');
        const found = right.some((member: Value) => same(member, left));
        one = op === 'in' ? found : !found;
      } else one = compare(op, left, right);
      result = (result ?? true) && one;
      left = right;
    }
    return result ?? left;
  }

  private sum(): Value {
    let left = this.product();
    for (;;) {
      if (this.op('+') || this.op('-')) {
        const minus = this.op('-');
        this.at += 1;
        const right = this.product();
        if (typeof left === 'string' && typeof right === 'string' && !minus) left = left + right;
        else left = this.numbers(left) + (minus ? -1 : 1) * this.numbers(right);
      } else return left;
    }
  }

  private product(): Value {
    let left = this.unary();
    for (;;) {
      const next = this.peek();
      if (next?.t === 'op' && ['*', '/', '%'].includes(next.v)) {
        this.at += 1;
        const right = this.numbers(this.unary());
        const a = this.numbers(left);
        if (next.v !== '*' && right === 0) throw new FormulaError('syntax', 'Division by zero');
        left = next.v === '*' ? a * right : next.v === '/' ? a / right : ((a % right) + right) % right;
      } else return left;
    }
  }

  private unary(): Value {
    if (this.op('-')) {
      this.at += 1;
      return -this.numbers(this.unary());
    }
    if (this.op('+')) {
      this.at += 1;
      return this.numbers(this.unary());
    }
    return this.atom();
  }

  private numbers(value: Value): number {
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (!isNumber(value)) throw new FormulaError('syntax', 'A number was expected');
    return value;
  }

  private atom(): Value {
    const next = this.peek();
    if (!next) throw new FormulaError('syntax', 'The formula ends too soon');
    this.at += 1;
    if (next.t === 'num' || next.t === 'str') return next.v;
    if (next.t === 'name') {
      if (next.v === 'True' || next.v === 'true') return true;
      if (next.v === 'False' || next.v === 'false') return false;
      if (['and', 'or', 'not', 'in'].includes(next.v)) throw new FormulaError('syntax', 'Unexpected word');
      if (!(next.v in this.scope)) throw new FormulaError('name', next.v);
      return this.scope[next.v];
    }
    if (next.v === '(' || next.v === '[') {
      const close = next.v === '(' ? ')' : ']';
      const items: Value[] = [];
      let sawComma = false;
      if (!this.op(close)) {
        items.push(this.or());
        while (this.op(',')) {
          sawComma = true;
          this.at += 1;
          if (this.op(close)) break;
          items.push(this.or());
        }
      }
      if (!this.op(close)) throw new FormulaError('syntax', 'A bracket is not closed');
      this.at += 1;
      // `(x)` is x; `(x,)`, `()` and `[x]` are lists.
      return close === ')' && items.length === 1 && !sawComma ? items[0] : items;
    }
    throw new FormulaError('syntax', `Unexpected ${next.v}`);
  }
}

/** Whether the formula holds for the readings; throws a {@link FormulaError} when it is not a formula this reads or names an unknown name. */
export function evaluateFormula(
  formula: string,
  scope: Readonly<Record<string, number | string>>,
): boolean {
  return truthy(new Parser(tokenize(formula), scope).run());
}
