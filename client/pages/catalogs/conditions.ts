/**
 * ERPNext's `depends_on`, `mandatory_depends_on` and `read_only_depends_on` as data (docs/design/accounting-fields/khai-bao.md,
 * the column "điều kiện hiện / bắt buộc"). A condition looks at one field of the same record or line, or at a field of the
 * record a line belongs to (`parent`). A list of conditions holds when any of them does.
 */
export interface Condition {
  readonly field?: string;
  /** The field is of the record the line belongs to. */
  readonly parent?: boolean;
  /** Holds while the field is one of these. */
  readonly oneOf?: readonly string[];
  /** Holds while the field has a value (a number other than 0, a yes) when true, while it has none when false. */
  readonly filled?: boolean;
  /** Holds only while all of these hold too (a field is shown for a type of account and a leaf only). */
  readonly allOf?: readonly Condition[];
  /** Holds when the rest does not. */
  readonly not?: boolean;
}

export type Rule = Condition | readonly Condition[];

/** A field as the form holds it: a value as text. `parent` is the record's own values when the fields are a line's. */
export interface Scope {
  readonly values: Readonly<Record<string, string>>;
  readonly parent?: Readonly<Record<string, string>>;
}

/** What ERPNext reads as "no value": nothing, a blank, 0, false, no. */
export function isFilled(value: string | undefined): boolean {
  const text = (value ?? '').trim();
  if (!text) return false;
  if (text === 'false' || text === 'no') return false;
  return !/^-?0+(\.0+)?$/u.test(text);
}

function holdsOne(condition: Condition, scope: Scope): boolean {
  const value = condition.field
    ? (condition.parent ? scope.parent : scope.values)?.[condition.field]
    : undefined;
  let held = true;
  if (condition.allOf)
    held = condition.allOf.every((item) => holdsOne(item, scope));
  if (condition.oneOf) held = held && condition.oneOf.includes(value ?? '');
  if (condition.filled !== undefined && condition.field)
    held = held && isFilled(value) === condition.filled;
  return condition.not ? !held : held;
}

/** Whether a rule holds; a rule that is not given holds for `otherwise`. */
export function holds(
  rule: Rule | undefined,
  scope: Scope,
  otherwise = false,
): boolean {
  if (!rule) return otherwise;
  const list: readonly Condition[] = Array.isArray(rule)
    ? (rule as readonly Condition[])
    : [rule as Condition];
  return list.some((condition) => holdsOne(condition, scope));
}

/** The rules of one line table, by field. */
export interface LineRules {
  /** The field shows only while this holds. */
  readonly depends?: Readonly<Record<string, Rule>>;
  /** The field is required only while this holds. */
  readonly mandatory?: Readonly<Record<string, Rule>>;
  /**
   * The table asks for the field but the server fills it from the item or the company before refusing it, so the form does not
   * stop a draft for it: the cell is drawn as required (no "không bắt buộc", no clear button) and nothing more.
   */
  readonly expected?: Readonly<Record<string, Rule>>;
  /** The field cannot be typed in while this holds. */
  readonly readOnly?: Readonly<Record<string, Rule>>;
}

/**
 * The number beside which a field's unit is named: the unit follows another field's value (the discount of a term is
 * a share or an amount by its type).
 */
export interface UnitRule {
  readonly by: string;
  readonly map: Readonly<
    Record<string, 'percent' | 'money' | 'days' | 'months'>
  >;
  readonly otherwise: 'percent' | 'money' | 'days' | 'months';
}

export function unitOf(
  rule: UnitRule,
  values: Readonly<Record<string, string>>,
): 'percent' | 'money' | 'days' | 'months' {
  return rule.map[values[rule.by] ?? ''] ?? rule.otherwise;
}
