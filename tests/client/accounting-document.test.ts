// The accounting document frame and the journal entry screen (docs/design/accounting-ui.md, sections 4 and 7): the totals of the
// lines, the refusals the server names by cell, the refusal of the preview in place of entries, and the net price range.
import { ApiClientError } from '@nocobase/app-client';
import { describe, expect, it } from 'vitest';

import { issuesOfError } from '../../client/components/accounting-document/ledger.js';
import {
  fieldErrorsOf,
  pathOfLocation,
} from '../../client/components/record-page/model.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import { lineChecks } from '../../client/pages/catalogs/line-checks.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import {
  JOURNAL_LINE_RULES,
  JOURNAL_HEAD,
} from '../../client/pages/accounting/journal/config.js';
import {
  JOURNAL_LINES_SPEC,
  totalsOf,
  withoutZeroSides,
} from '../../client/pages/accounting/journal/lines-spec.js';

/** An error as the application answers: `ApiError` with its reason, field violations and the cell it names. */
function refusal(error: Record<string, unknown>): ApiClientError {
  return new ApiClientError('refused', {
    status: 400,
    payload: { error },
  } as never);
}

const draftWith = (
  catalog: Record<string, string>[],
  table = 'taxes',
): CatalogDraft => ({
  values: {},
  lines: {
    [table]: catalog.map((values, index) => ({ key: `row-${index}`, values })),
  },
});

describe('the lines of a journal entry', () => {
  it('adds the two sides and shows the difference', () => {
    const rows = draftWith(
      [
        { debitInAccountCurrency: '5500000' },
        { creditInAccountCurrency: '5000000' },
        { creditInAccountCurrency: '400000' },
      ],
      'accounts',
    ).lines.accounts;
    expect(totalsOf(rows)).toEqual({
      debit: 5_500_000,
      credit: 5_400_000,
      difference: 100_000,
    });
  });

  it('adds without floating-point crumbs', () => {
    const rows = draftWith(
      [{ debitInAccountCurrency: '0.1' }, { creditInAccountCurrency: '0.1' }],
      'accounts',
    ).lines.accounts;
    expect(totalsOf(rows).difference).toBe(0);
  });

  it('starts a new line with the amount that balances the others', () => {
    const start = JOURNAL_LINES_SPEC.newLine as (
      rows: readonly { key: string; values: Record<string, string> }[],
      parent: undefined,
    ) => Record<string, string>;
    const debit = [{ key: 'a', values: { debitInAccountCurrency: '700' } }];
    const credit = [{ key: 'a', values: { creditInAccountCurrency: '40' } }];
    expect(start(debit, undefined)).toEqual({
      creditInAccountCurrency: '700',
    });
    expect(start(credit, undefined)).toEqual({
      debitInAccountCurrency: '40',
    });
    expect(start([], undefined)).toEqual({});
  });

  it('empties the other side when one side is typed', () => {
    const after = JOURNAL_LINES_SPEC.afterChange!(
      'debitInAccountCurrency',
      { debitInAccountCurrency: '10', creditInAccountCurrency: '10' },
      { index: 0 },
    );
    expect(after.creditInAccountCurrency).toBe('');
  });

  it('shows an unused side of a saved line as empty, not 0', () => {
    const saved = withoutZeroSides(
      draftWith(
        [{ debitInAccountCurrency: '0', creditInAccountCurrency: '12' }],
        'accounts',
      ),
    );
    expect(saved.lines.accounts[0].values).toMatchObject({
      debitInAccountCurrency: '',
      creditInAccountCurrency: '12',
    });
  });

  it('asks for a party on a receivable account and a cost centre on a profit-and-loss one', () => {
    const scope = (values: Record<string, string>) => ({ values });
    expect(
      holds(
        JOURNAL_LINE_RULES.mandatory?.party,
        scope({ accountType: 'receivable' }),
      ),
    ).toBe(true);
    expect(
      holds(
        JOURNAL_LINE_RULES.mandatory?.party,
        scope({ accountType: 'cash' }),
      ),
    ).toBe(false);
    expect(
      holds(
        JOURNAL_LINE_RULES.mandatory?.costCenter,
        scope({ reportType: 'profitAndLoss' }),
      ),
    ).toBe(true);
    expect(
      holds(
        JOURNAL_LINE_RULES.mandatory?.costCenter,
        scope({ reportType: 'balanceSheet' }),
      ),
    ).toBe(false);
  });

  it('asks for the number and date of the bank document on a bank entry only', () => {
    const rule = JOURNAL_HEAD.mandatory?.chequeNo;
    expect(holds(rule, { values: { voucherType: 'bankEntry' } })).toBe(true);
    expect(holds(rule, { values: { voucherType: 'cashEntry' } })).toBe(false);
  });
});

describe('a refusal that names its cell', () => {
  const taxRange = refusal({
    reason: 'ACCOUNTING_ITEM_TAX_RATE_RANGE',
    message:
      'Taxes row 1: the maximum net rate cannot be smaller than the minimum net rate.',
    metadata: { location: { field: 'maximumNetRate', line: 'taxes', row: 1 } },
  });

  it('turns the location of a line into the field path of its cell', () => {
    expect(
      pathOfLocation({ field: 'maximumNetRate', line: 'taxes', row: 1 }),
    ).toBe('lines.taxes.0.maximumNetRate');
    expect(pathOfLocation({ field: 'difference' })).toBe('difference');
  });

  it('is read from the location when the field violations do not carry it', () => {
    expect(Object.keys(fieldErrorsOf(taxRange))).toEqual([
      'lines.taxes.0.maximumNetRate',
    ]);
  });

  it('prefers the field violation when there is one', () => {
    const both = refusal({
      reason: 'ACCOUNTING_ITEM_TAX_RATE_RANGE',
      message: 'm',
      fieldViolations: [
        { field: 'lines.taxes.0.maximumNetRate', description: 'd' },
      ],
      metadata: {
        location: { field: 'maximumNetRate', line: 'taxes', row: 1 },
      },
    });
    expect(fieldErrorsOf(both)).toEqual({
      'lines.taxes.0.maximumNetRate': 'd',
    });
  });

  it('shows the refusal of the preview as an issue of the document, with its line', () => {
    const unbalanced = refusal({
      reason: 'ACCOUNTING_JE_PARTY_REQUIRED',
      message: 'Party is required',
      metadata: { location: { field: 'party', line: 'accounts', row: 2 } },
    });
    expect(issuesOfError(unbalanced)).toEqual([
      {
        reason: 'ACCOUNTING_JE_PARTY_REQUIRED',
        message: 'Party is required',
        line: 2,
      },
    ]);
    expect(
      issuesOfError(refusal({ reason: 'HTTP_500', message: 'x' })),
    ).toBeUndefined();
    expect(issuesOfError(new Error('network'))).toBeUndefined();
  });
});

describe('the net price range of an item tax row', () => {
  const rows = (min: string, max: string) =>
    draftWith([{ minimumNetRate: min, maximumNetRate: max }]);

  it('refuses a largest price below the smallest, on the cell of the largest', () => {
    const found = lineChecks('item', 'taxes', rows('100000', '50000'));
    expect(Object.keys(found)).toEqual(['lines.taxes.0.maximumNetRate']);
  });

  it('counts an empty end as 0, as the server does', () => {
    expect(lineChecks('item', 'taxes', rows('5', ''))).not.toEqual({});
  });

  it('lets a proper range, an empty range and an item group through (item.py checks items only)', () => {
    expect(lineChecks('item', 'taxes', rows('1', '9'))).toEqual({});
    expect(lineChecks('item', 'taxes', rows('', ''))).toEqual({});
    expect(lineChecks('itemGroup', 'taxes', rows('100000', '50000'))).toEqual(
      {},
    );
  });
});
