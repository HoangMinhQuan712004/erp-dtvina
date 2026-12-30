import { companyNow } from '../../../pages/accounting/assets/movement-fields.js';
import type {
  CatalogDraft,
  LineDraft,
} from '../../../pages/catalogs/form-model.js';

const TIMES = ['failureDate', 'completionDate'] as const;
const TYPED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;

/** A time typed on the company's clock, as a moment: the server's own clock may be another. */
export const momentOf = (typed: string): string =>
  TYPED.test(typed) ? `${typed}:00+07:00` : typed;

/** The core's boxes show the first characters of what is saved, which is UTC: seven hours early. */
export function onCompanyClock(draft: CatalogDraft): CatalogDraft {
  const values = { ...draft.values };
  for (const name of TIMES) {
    const at = values[name];
    if (at && !TYPED.test(at) && !Number.isNaN(Date.parse(at)))
      values[name] = companyNow(new Date(at));
  }
  return { ...draft, values };
}

/** The draft after a change, with each time nobody touched as it was saved: it does not count as edited. */
export function untouchedTimes(
  saved: CatalogDraft,
  shown: CatalogDraft,
  next: CatalogDraft,
): CatalogDraft {
  const values = { ...next.values };
  for (const name of TIMES)
    if (values[name] === shown.values[name] && saved.values[name])
      values[name] = saved.values[name];
  return { ...next, values };
}

// ---------------------------------------------------------------------------------------------------- what a repair sends

const HEAD = [
  'asset',
  'repairStatus',
  'failureDate',
  'completionDate',
  'repairedBy',
  'description',
  'actionsPerformed',
  'repairCost',
];
/** The rate and the value are the stock ledger's. */
const PART = ['itemCode', 'warehouse', 'consumedQuantity'];
export const PARTS_LINE = 'stockItems';

interface Body {
  readonly values?: Readonly<Record<string, unknown>>;
  readonly lines?: Readonly<
    Record<string, readonly { readonly values: Record<string, unknown> }[]>
  >;
}

const only = (
  from: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(from)
      .filter(([name]) => names.includes(name))
      .map(([name, value]) => [
        name,
        (TIMES as readonly string[]).includes(name) && typeof value === 'string'
          ? momentOf(value)
          : value,
      ]),
  );

/**
 * What a person writes on a repair. The core's own list leaves the parts out (and who repaired it, and the cost typed by hand), so
 * parts chosen on its screen were never saved and never left the warehouse.
 */
export function repairBody(
  body: Body | undefined,
): Record<string, unknown> | undefined {
  if (!body) return undefined;
  const values = only(body.values ?? {}, HEAD);
  const parts = body.lines?.[PARTS_LINE];
  if (!Object.keys(values).length && !parts) return undefined;
  return {
    ...(body.values ? { values } : {}),
    ...(parts
      ? {
          lines: {
            [PARTS_LINE]: parts.map((row) => ({
              values: only(row.values, PART),
            })),
          },
        }
      : {}),
  };
}

export const partsOf = (draft: CatalogDraft): readonly LineDraft[] =>
  draft.lines[PARTS_LINE] ?? [];
