import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';

/**
 * The four tax industry groups of Điều 12 khoản 2 Luật GTGT and the rate each has from a day (docs/design/ban-hang-fields/
 * dot-6-nganh-thue-dia-diem.md, 1.1 and 1.2). The groups and rates are a catalog (`taxIndustryGroups`, its table `rates`); the
 * seed that makes the four of the law is `database/main/seeds/202612270810_sales_tax_industry_groups.ts`.
 */

/** `YYYY-MM-DD` of a date column's value, whichever the driver gives. */
const isoDay = (value: unknown): string =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

export type TaxKind = 'vat' | 'pit';

export interface TaxRate {
  readonly rate: number;
  readonly effectiveFrom: string;
}

/**
 * The rate of `group` for `kind` on `onDate`: the row with the latest `effectiveFrom` not after the day, or null when none applies yet.
 * A rate added later changes no day before its own `effectiveFrom`, so an invoice dated before keeps the rate it was made with.
 */
export async function taxIndustryRateOn(
  connection: DatabaseConnection,
  group: string,
  kind: TaxKind,
  onDate: string,
): Promise<TaxRate | null> {
  const row = await connection.query
    .selectFrom('taxIndustryRates')
    .select(['rate', 'effectiveFrom'])
    .where('documentId', '=', group)
    .where('kind', '=', kind)
    .where('effectiveFrom', '<=', onDate)
    .orderBy('effectiveFrom', 'desc')
    .limit(1)
    .executeTakeFirst<{ rate: number | string; effectiveFrom: string | Date }>();
  return row
    ? { rate: Number(row.rate), effectiveFrom: isoDay(row.effectiveFrom) }
    : null;
}

/** The rules of `taxIndustryGroup`: a day has one rate for a kind of tax (the table's unique key, answered as 409 instead of a 500). */
export function taxIndustryGroupRules(): DocumentRules {
  return {
    lines: async (_context, { lines }) => {
      const seen = new Set<string>();
      for (const [index, row] of (lines?.rates ?? []).entries()) {
        const key = `${String(row.kind)}|${isoDay(row.effectiveFrom)}`;
        if (seen.has(key))
          throw new DocumentError(
            'SALES_TAX_RATE_DUPLICATE',
            'This kind of tax already has a rate from this day.',
            `lines.rates.${index}.effectiveFrom`,
          );
        seen.add(key);
      }
    },
  };
}
