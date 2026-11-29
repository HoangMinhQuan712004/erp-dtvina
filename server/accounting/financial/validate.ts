import type { AccountNode } from '../reports/shared.js';
import {
  FormulaError,
  REFERENCE_CODE,
  RESERVED_WORDS,
  referencesOf,
} from './formula.js';
import type { SourceRegistry } from './sources.js';
import {
  BALANCE_TYPES,
  DATA_SOURCES,
  LAYOUT_SOURCES,
  type TemplateRowSeed,
} from './template-types.js';

/**
 * The checks of a template (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.2; ERPNext `TemplateValidator`,
 * financial_report_validation.py:130): the reference codes, the fields a source asks for, the formulas, the circular references, the
 * account filters and the custom sources. They run when a template is saved and again when it runs (a template written to the table by
 * hand is checked too). A problem names its row and the reason, which the client translates.
 */
export interface TemplateProblem {
  readonly reason: string;
  readonly message: string;
  /** 1-based number of the row. */
  readonly row?: number;
  readonly code?: string;
  readonly detail?: Record<string, unknown>;
}

/** The columns of an account a filter may name, with how the engine reads each. */
export const FILTER_FIELDS = [
  'account_category',
  'account_number',
  'account_type',
  'root_type',
  'report_type',
  'name',
  'parent_account',
  'is_group',
] as const;
const FILTER_OPERATORS = new Set([
  '=',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  'in',
  'not in',
  'like',
  'not like',
  'ilike',
  'regex',
  'between',
  'is',
]);
const REGEX_MAX = 120;

export type FilterCondition = [string, string, unknown];
export type FilterExpression =
  FilterCondition | { and: FilterExpression[] } | { or: FilterExpression[] };

function checkCondition(value: unknown): string | null {
  if (!Array.isArray(value) || value.length !== 3)
    return 'A condition is [field, operator, value].';
  const [field, operator, operand] = value as unknown[];
  if (
    typeof field !== 'string' ||
    !(FILTER_FIELDS as readonly string[]).includes(field)
  )
    return `${String(field)} is not a field an account filter may use.`;
  if (typeof operator !== 'string' || !FILTER_OPERATORS.has(operator))
    return `${String(operator)} is not an operator an account filter may use.`;
  if ((operator === 'in' || operator === 'not in') && !Array.isArray(operand))
    return `${operator} needs a list.`;
  if (
    operator === 'between' &&
    !(Array.isArray(operand) && operand.length === 2)
  )
    return 'between needs two values.';
  if (operator === 'regex') {
    if (typeof operand !== 'string' || operand.length > REGEX_MAX)
      return `A pattern is a text of at most ${REGEX_MAX} characters.`;
    try {
      new RegExp(operand);
    } catch {
      return 'The pattern is not valid.';
    }
  }
  return null;
}

/** `FilterExpressionParser`: the JSON of a filter as an expression, or the problem with it. */
export function parseFilter(
  text: string,
): { expression: FilterExpression } | { problem: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { problem: 'The account filter is not valid JSON.' };
  }
  const walk = (node: unknown, depth: number): string | null => {
    if (depth > 8) return 'The account filter is nested too deep.';
    if (Array.isArray(node)) return checkCondition(node);
    if (node && typeof node === 'object') {
      const keys = Object.keys(node);
      if (keys.length !== 1 || (keys[0] !== 'and' && keys[0] !== 'or'))
        return 'A group is {"and": [...]} or {"or": [...]}.';
      const list = (node as Record<string, unknown>)[keys[0]];
      if (!Array.isArray(list) || !list.length)
        return 'A group holds a list of conditions.';
      for (const child of list) {
        const problem = walk(child, depth + 1);
        if (problem) return problem;
      }
      return null;
    }
    return 'The account filter is a condition or a group.';
  };
  const problem = walk(parsed, 0);
  return problem ? { problem } : { expression: parsed as FilterExpression };
}

export interface AccountFacts {
  readonly account: AccountNode;
  readonly category: string | null;
}

function likeToRegExp(pattern: string): RegExp {
  const wrapped = pattern.includes('%') ? pattern : `%${pattern}%`;
  const source = wrapped
    .split('%')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`, 'is');
}

function fieldOf(facts: AccountFacts, field: string): unknown {
  const { account } = facts;
  switch (field) {
    case 'account_category':
      return facts.category;
    case 'account_number':
      return account.number;
    case 'account_type':
      return account.accountType;
    case 'root_type':
      return account.rootType;
    case 'report_type':
      return account.reportType;
    case 'name':
      return account.name;
    case 'parent_account':
      return account.parent;
    case 'is_group':
      return account.isGroup;
    default:
      return null;
  }
}

/** The condition of a filter on one account (ERPNext compares in SQL; the chart is hundreds of accounts, so this is memory). */
export function matches(
  expression: FilterExpression,
  facts: AccountFacts,
): boolean {
  if (Array.isArray(expression)) {
    const [field, operator, operand] = expression;
    const raw = fieldOf(facts, field);
    const text =
      typeof raw === 'string' ||
      typeof raw === 'number' ||
      typeof raw === 'boolean'
        ? String(raw)
        : '';
    switch (operator) {
      case '=':
        return typeof operand === 'boolean' || typeof raw === 'boolean'
          ? Boolean(raw) === Boolean(operand)
          : text === String(operand);
      case '!=':
        return typeof operand === 'boolean' || typeof raw === 'boolean'
          ? Boolean(raw) !== Boolean(operand)
          : text !== String(operand);
      case '<':
        return text < String(operand);
      case '>':
        return text > String(operand);
      case '<=':
        return text <= String(operand);
      case '>=':
        return text >= String(operand);
      case 'in':
        return (operand as unknown[]).map(String).includes(text);
      case 'not in':
        return !(operand as unknown[]).map(String).includes(text);
      case 'like':
      case 'ilike':
        return likeToRegExp(String(operand)).test(text);
      case 'not like':
        return !likeToRegExp(String(operand)).test(text);
      case 'regex':
        return new RegExp(String(operand)).test(text);
      case 'between': {
        const [low, high] = operand as unknown[];
        return text >= String(low) && text <= String(high);
      }
      case 'is':
        return String(operand).toLowerCase() === 'set'
          ? text !== ''
          : text === '';
      default:
        return false;
    }
  }
  if ('and' in expression)
    return expression.and.every((e) => matches(e, facts));
  return expression.or.some((e) => matches(e, facts));
}

export interface CustomSourceCall {
  readonly source: string;
  readonly params: unknown;
}

export function parseSourceCall(
  text: string,
): CustomSourceCall | { problem: string } {
  try {
    const parsed = JSON.parse(text) as { source?: unknown; params?: unknown };
    if (!parsed || typeof parsed.source !== 'string')
      return {
        problem: 'A custom source row is {"source": name, "params": {...}}.',
      };
    return { source: parsed.source, params: parsed.params ?? {} };
  } catch {
    return { problem: 'The custom source row is not valid JSON.' };
  }
}

export function validateRows(
  rows: readonly TemplateRowSeed[],
  registry: SourceRegistry,
): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const add = (
    reason: string,
    message: string,
    row?: number,
    code?: string,
    detail?: Record<string, unknown>,
  ): void => {
    problems.push({ reason, message, row, code, detail });
  };
  const seen = new Map<string, number>();
  rows.forEach((row, index) => {
    const at = index + 1;
    if (!(DATA_SOURCES as readonly string[]).includes(row.dataSource))
      add(
        'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
        `Row ${at}: ${String(row.dataSource)} is not a data source.`,
        at,
        row.referenceCode,
      );
    const code = row.referenceCode?.trim();
    if (code) {
      if (!REFERENCE_CODE.test(code))
        add(
          'ACCOUNTING_REPORT_TEMPLATE_CODE_INVALID',
          `Row ${at}: ${code} is not a valid line reference. Start with a letter, then letters, digits and underscores.`,
          at,
          code,
        );
      else if (RESERVED_WORDS.has(code))
        add(
          'ACCOUNTING_REPORT_TEMPLATE_CODE_RESERVED',
          `Row ${at}: ${code} is a reserved word.`,
          at,
          code,
        );
      if (seen.has(code))
        add(
          'ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE',
          `Row ${at}: ${code} is already the reference of row ${seen.get(code)}.`,
          at,
          code,
          { other: seen.get(code) },
        );
      else seen.set(code, at);
    } else if (!LAYOUT_SOURCES.includes(row.dataSource))
      add(
        'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
        `Row ${at}: a row with a value needs a line reference.`,
        at,
      );
  });
  const names = new Set(seen.keys());
  const edges = new Map<string, string[]>();
  rows.forEach((row, index) => {
    const at = index + 1;
    const code = row.referenceCode;
    const formula = row.calculationFormula?.trim() ?? '';
    if (row.dataSource === 'accountData') {
      if (
        !row.balanceType ||
        !(BALANCE_TYPES as readonly string[]).includes(row.balanceType)
      )
        add(
          'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
          `Row ${at}: an account row needs a balance type.`,
          at,
          code,
        );
      if (!formula)
        add(
          'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
          `Row ${at}: an account row needs an account filter.`,
          at,
          code,
        );
      else {
        const parsed = parseFilter(formula);
        if ('problem' in parsed)
          add(
            'ACCOUNTING_REPORT_TEMPLATE_FILTER',
            `Row ${at}: ${parsed.problem}`,
            at,
            code,
          );
      }
    } else if (row.dataSource === 'calculatedAmount') {
      if (!formula) {
        add(
          'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
          `Row ${at}: a calculated row needs a formula.`,
          at,
          code,
        );
        return;
      }
      try {
        const refs = referencesOf(formula);
        edges.set(code, refs);
        for (const ref of refs)
          if (!names.has(ref))
            add(
              'ACCOUNTING_REPORT_TEMPLATE_FORMULA_NAME',
              `Row ${at}: ${ref} is not a row of the template.`,
              at,
              code,
              { name: ref },
            );
      } catch (error) {
        if (error instanceof FormulaError)
          add(
            'ACCOUNTING_REPORT_TEMPLATE_FORMULA',
            `Row ${at}: ${error.message}`,
            at,
            code,
          );
        else throw error;
      }
    } else if (row.dataSource === 'customSource') {
      if (!formula) {
        add(
          'ACCOUNTING_REPORT_TEMPLATE_REQUIRED',
          `Row ${at}: a custom source row needs its source.`,
          at,
          code,
        );
        return;
      }
      const call = parseSourceCall(formula);
      if ('problem' in call) {
        add(
          'ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS',
          `Row ${at}: ${call.problem}`,
          at,
          code,
        );
        return;
      }
      const source = registry.get(call.source);
      if (!source) {
        add(
          'ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN',
          `Row ${at}: ${call.source} is not a registered source.`,
          at,
          code,
          { source: call.source },
        );
        return;
      }
      const checked = source.schema.safeParse(call.params);
      if (!checked.success)
        add(
          'ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS',
          `Row ${at}: the parameters of ${call.source} are not valid: ${checked.error.issues[0]?.message ?? ''}`,
          at,
          code,
          { source: call.source },
        );
    }
  });
  // Circular references: a depth-first walk over the formulas.
  const state = new Map<string, 1 | 2>();
  const cycle: string[] = [];
  const visit = (name: string, path: string[]): boolean => {
    if (state.get(name) === 2) return false;
    if (state.get(name) === 1) {
      cycle.push(...path.slice(path.indexOf(name)), name);
      return true;
    }
    state.set(name, 1);
    for (const next of edges.get(name) ?? [])
      if (visit(next, [...path, name])) return true;
    state.set(name, 2);
    return false;
  };
  for (const name of edges.keys())
    if (visit(name, [])) {
      add(
        'ACCOUNTING_REPORT_TEMPLATE_CYCLE',
        `The formulas refer to each other in a circle: ${cycle.join(' -> ')}.`,
        seen.get(name),
        name,
        { cycle },
      );
      break;
    }
  return problems;
}
