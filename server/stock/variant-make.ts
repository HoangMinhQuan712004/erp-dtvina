import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentCaller,
  DocumentService,
} from '../documents/service.js';
import { stockError } from './errors.js';
import { variantGrid } from './variant-views.js';
import {
  combinationKey,
  MAX_VARIANT_COMBINATIONS,
  NOT_COPIED_TO_VARIANTS,
  readAttributes,
  valueProblem,
  type Combination,
} from './variants.js';

/** What a run made: the variants it created and the combinations that already had one. */
export interface MadeVariants {
  readonly created: readonly {
    readonly id: string;
    readonly code: string | null;
    readonly name: string;
  }[];
  readonly existing: readonly {
    readonly id: string;
    readonly code: string | null;
  }[];
}

/** The combinations of `combinations` that have no variant yet, and the template's grid they were counted against. */
export async function freshCombinations(
  db: DatabaseConnection,
  templateId: string,
  combinations: readonly Combination[],
): Promise<{ fresh: Combination[]; made: number }> {
  const grid = await variantGrid(db, templateId);
  if (!grid)
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_TEMPLATE',
      'The item is not a template with variants.',
    );
  const seen = new Set(
    grid.variants.map((variant) => combinationKey(variant.attributes)),
  );
  const fresh: Combination[] = [];
  for (const combination of combinations) {
    const key = combinationKey(combination);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(combination);
  }
  return { fresh, made: grid.variants.length };
}

/**
 * Makes one variant for each combination (a value of each attribute, by attribute id) that does not exist yet. A variant takes the
 * fields and tables of the template a copy takes, its attribute rows, and a code from the numbering. Running it again with the same
 * combinations makes nothing new, which is what lets the job of a large run be replayed.
 */
export async function makeVariants(
  deps: {
    readonly database: () => DatabaseConnection;
    readonly documents: () => DocumentService;
  },
  caller: DocumentCaller,
  id: string,
  combinations: readonly Combination[],
  /** Called after each variant (a job yields to the event loop here). */
  after?: () => Promise<void>,
): Promise<MadeVariants> {
  const grid = await variantGrid(deps.database(), id);
  if (!grid)
    throw stockError(
      'ACCOUNTING_STOCK_VARIANT_TEMPLATE',
      'The item is not a template with variants.',
    );
  const ids = grid.attributes.map((attribute) => attribute.id);
  const infos = await readAttributes(deps.database(), ids);
  const seen = new Map(
    grid.variants.map((variant) => [
      combinationKey(variant.attributes),
      variant,
    ]),
  );
  const { values: template, lines } = await deps
    .documents()
    .copyValues(caller, 'item', id);
  const created: { id: string; code: string | null; name: string }[] = [];
  const existing: { id: string; code: string | null }[] = [];
  for (const combination of combinations) {
    const problem = Object.entries(combination).find(([attribute, value]) => {
      const info = infos.get(attribute);
      return (
        !ids.includes(attribute) || !info || valueProblem(info, value) !== null
      );
    });
    if (problem) {
      const info = infos.get(problem[0]);
      const kind = info ? valueProblem(info, problem[1]) : null;
      throw stockError(
        kind === 'RANGE'
          ? 'ACCOUNTING_STOCK_VARIANT_RANGE'
          : kind === 'STEP'
            ? 'ACCOUNTING_STOCK_VARIANT_STEP'
            : 'ACCOUNTING_STOCK_VARIANT_VALUE',
        `${problem[0]}: ${problem[1]} is not a value the template offers.`,
        undefined,
        { attribute: problem[0], value: problem[1] },
      );
    }
    const key = combinationKey(combination);
    const there = seen.get(key);
    if (there) {
      existing.push({ id: there.id, code: there.code });
      continue;
    }
    if (seen.size >= MAX_VARIANT_COMBINATIONS)
      throw stockError(
        'ACCOUNTING_STOCK_VARIANT_TOO_MANY',
        `A template has at most ${MAX_VARIANT_COMBINATIONS} variants.`,
      );
    const text = ids
      .map((attribute) => combination[attribute])
      .filter(Boolean)
      .join(' ');
    const values: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(template))
      if (!NOT_COPIED_TO_VARIANTS.has(name)) values[name] = value;
    values.name = `${(typeof template.name === 'string' ? template.name : grid.template.name)} ${text}`;
    values.hasVariants = false;
    values.variantOf = id;
    values.variantBasedOn = 'itemAttribute';
    const made = await deps.documents().create(caller, 'item', {
      values,
      lines: {
        ...lines,
        variantAttributes: Object.entries(combination).map(
          ([attribute, attributeValue]) => ({
            values: { attribute, attributeValue },
          }),
        ),
      },
    });
    seen.set(key, {
      id: String(made.id),
      code: (made.code as string | null) ?? null,
      name: String(made.name),
      active: true,
      attributes: combination,
      stockQty: 0,
      issuedQty: 0,
      coverDays: null,
    });
    created.push({
      id: String(made.id),
      code: (made.code as string | null) ?? null,
      name: String(made.name),
    });
    if (after) await after();
  }
  return { created, existing };
}
