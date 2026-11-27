// U2: ERPNext's depends_on / mandatory_depends_on as data (conditions.ts), the checks of a whole line table made before the
// server is asked (line-checks.ts), and what they do to a form's problems (form-model.ts, `problemsOf`).
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import {
  holds,
  isFilled,
  unitOf,
} from '../../client/pages/catalogs/conditions.js';
import {
  fieldShown,
  problemsOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { lineChecks } from '../../client/pages/catalogs/line-checks.js';

const row = (values: Record<string, string>, key = 'r') => ({ key, values });
const draftWith = (
  table: string,
  rows: Record<string, string>[],
  values: Record<string, string> = {},
): CatalogDraft => ({
  values,
  lines: { [table]: rows.map((item, index) => row(item, `r${index}`)) },
});

describe('conditions', () => {
  it('reads "no value" as ERPNext does: nothing, blank, 0, false, no', () => {
    for (const none of [undefined, '', ' ', '0', '0.00', 'false', 'no'])
      expect(isFilled(none)).toBe(false);
    for (const some of ['1', '0.5', 'true', 'x'])
      expect(isFilled(some)).toBe(true);
  });

  it('holds when any condition of a list holds, and not when it is negated', () => {
    const scope = { values: { chargeType: 'actual', category: 'total' } };
    expect(holds({ field: 'chargeType', oneOf: ['actual'] }, scope)).toBe(true);
    expect(
      holds({ field: 'chargeType', oneOf: ['actual'], not: true }, scope),
    ).toBe(false);
    expect(
      holds(
        [
          { field: 'chargeType', oneOf: ['onNetTotal'] },
          { field: 'category', oneOf: ['total'] },
        ],
        scope,
      ),
    ).toBe(true);
    expect(holds(undefined, scope, true)).toBe(true);
    expect(holds(undefined, scope)).toBe(false);
  });

  it('looks at the record a line belongs to with `parent`, and joins conditions with allOf', () => {
    const scope = {
      values: { x: '1' },
      parent: { allocate: 'true' },
    };
    expect(
      holds({ field: 'allocate', parent: true, filled: true }, scope),
    ).toBe(true);
    expect(
      holds(
        {
          allOf: [
            { field: 'x', filled: true },
            { field: 'allocate', parent: true, filled: false },
          ],
        },
        scope,
      ),
    ).toBe(false);
  });

  it('names the unit of a number by another field', () => {
    const rule = {
      by: 'discountType',
      map: { percentage: 'percent', amount: 'money' },
      otherwise: 'percent',
    } as const;
    expect(unitOf(rule, { discountType: 'amount' })).toBe('money');
    expect(unitOf(rule, {})).toBe('percent');
  });
});

describe('line checks', () => {
  it('makes the shares of a payment terms template add to 100, and says a template has a row', () => {
    const check = (rows: Record<string, string>[]) =>
      lineChecks('paymentTermsTemplate', 'terms', draftWith('terms', rows));
    expect(check([])).toHaveProperty(['lines.terms']);
    expect(check([{ paymentTerm: 'a', invoicePortion: '50' }])).toHaveProperty([
      'lines.terms',
    ]);
    expect(
      check([
        { paymentTerm: 'a', invoicePortion: '50', creditDays: '0' },
        { paymentTerm: 'b', invoicePortion: '50', creditDays: '30' },
      ]),
    ).toEqual({});
  });

  it('refuses a term repeated with the same days, naming the first row', () => {
    const problems = lineChecks(
      'paymentTermsTemplate',
      'terms',
      draftWith('terms', [
        { paymentTerm: 'a', invoicePortion: '50', creditDays: '0' },
        { paymentTerm: 'a', invoicePortion: '50', creditDays: '0' },
      ]),
    );
    expect(problems['lines.terms.1.dueDateBasedOn']).toMatchObject({
      key: 'catalogs.errors.duplicateTerm',
      values: { line: 1 },
    });
  });

  it('lets a tax row refer only to an earlier row, and not the first row to any', () => {
    const check = (rows: Record<string, string>[]) =>
      lineChecks(
        'salesTaxesAndChargesTemplate',
        'taxes',
        draftWith('taxes', rows),
      );
    expect(
      check([{ chargeType: 'onPreviousRowAmount', rowId: '1' }]),
    ).toHaveProperty(['lines.taxes.0.chargeType']);
    expect(
      check([
        { chargeType: 'onNetTotal' },
        { chargeType: 'onPreviousRowAmount', rowId: '2' },
      ]),
    ).toHaveProperty(['lines.taxes.1.rowId']);
    expect(
      check([
        { chargeType: 'onNetTotal' },
        { chargeType: 'onPreviousRowAmount', rowId: '1' },
      ]),
    ).toEqual({});
  });

  it('does not let an actual tax be included in the price', () => {
    const problems = lineChecks(
      'purchaseTaxesAndChargesTemplate',
      'taxes',
      draftWith('taxes', [
        { chargeType: 'actual', includedInPrintRate: 'true' },
      ]),
    );
    expect(problems['lines.taxes.0.includedInPrintRate']).toMatchObject({
      key: 'catalogs.errors.taxIncludedActual',
    });
  });

  it('names an account once in an item tax template', () => {
    const problems = lineChecks(
      'itemTaxTemplate',
      'taxes',
      draftWith('taxes', [
        { taxType: 'acc', taxRate: '10' },
        { taxType: 'acc', taxRate: '5' },
      ]),
    );
    expect(problems).toHaveProperty(['lines.taxes.1.taxType']);
  });
});

describe('what a form shows and requires by its values', () => {
  const config = CATALOG_CONFIGS.paymentTerm!;
  it('shows the credit months only for the months basis, and the discount validity only with a discount', () => {
    expect(
      fieldShown(config, 'creditMonths', {
        dueDateBasedOn: 'monthsAfterEndOfInvoiceMonth',
      }),
    ).toBe(true);
    expect(
      fieldShown(config, 'creditMonths', {
        dueDateBasedOn: 'daysAfterInvoiceDate',
      }),
    ).toBe(false);
    expect(fieldShown(config, 'discountValidity', { discount: '' })).toBe(
      false,
    );
    expect(fieldShown(config, 'discountValidity', { discount: '2' })).toBe(
      true,
    );
  });

  it('requires the discount validity while there is a discount, and not while a hidden field is empty', () => {
    const description = {
      key: 'paymentTerm',
      kind: 'catalog',
      title: 'x',
      subsystem: 'accounting',
      statuses: [],
      fields: ['name', 'discount', 'discountValidity', 'creditMonths'].map(
        (name) => ({
          name,
          type: name === 'name' ? 'string' : 'decimal',
          title: name,
          common: false,
          required: name === 'name',
          filterable: false,
          searchable: false,
        }),
      ),
      lines: [],
    } as unknown as DocumentTypeDescription;
    const problems = (values: Record<string, string>) =>
      problemsOf(
        description,
        { values, lines: {} },
        (field) => field.name,
        config,
      );
    expect(
      problems({ name: 'a', discount: '2', discountValidity: '' }),
    ).toHaveProperty(['discountValidity']);
    expect(problems({ name: 'a', discount: '', discountValidity: '' })).toEqual(
      {},
    );
  });
});
