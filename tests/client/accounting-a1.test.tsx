// A1 (docs/design/accounting-audit-b.md, 3 and 4): the filters the reconciliation tool and the reports gained.
import { describe, expect, it } from 'vitest';

import {
  filtersQuery,
  NO_FILTERS,
} from '../../client/pages/accounting/reconciliation/filters-model.js';
import {
  agingQuery,
  readAgingFilters,
} from '../../client/pages/accounting/reports/aging-model.js';
import {
  leavesAsRoots,
  ledgerQuery,
  readLedgerFilters,
  readTrialFilters,
  trialQuery,
  visibleRows,
  type TrialRow,
} from '../../client/pages/accounting/reports/model.js';

const NOW = new Date(2026, 10, 28);

describe('the reconciliation filters', () => {
  it('sends only what is filled, the limits cut to 1..500', () => {
    expect(filtersQuery(NO_FILTERS)).toEqual({});
    expect(
      filtersQuery({
        ...NO_FILTERS,
        costCenter: 'cc1',
        bankCash: 'acc112',
        invoiceName: 'HDB-0001',
        paymentName: 'PT-0002',
        invoiceAbove: '100',
        invoiceBelow: 'abc',
        paymentAbove: '5.5',
        invoiceLimit: '1000',
        paymentLimit: '25',
      }),
    ).toEqual({
      costCenter: 'cc1',
      bankCashAccount: 'acc112',
      invoiceName: 'HDB-0001',
      paymentName: 'PT-0002',
      minimumInvoiceAmount: '100',
      minimumPaymentAmount: '5.5',
      invoiceLimit: '500',
      paymentLimit: '25',
    });
  });
});

describe('the three report filters the server already took', () => {
  it('the ledger carries the counter-voucher on the URL and to the API', () => {
    const filters = readLedgerFilters(
      new URLSearchParams('againstVoucher=HDB-0007'),
      'generalLedger',
      NOW,
    );
    expect(filters.againstVoucher).toBe('HDB-0007');
    expect(ledgerQuery(filters, 'generalLedger').againstVoucher).toBe('HDB-0007');
    expect(
      ledgerQuery(readLedgerFilters(new URLSearchParams(), 'generalLedger', NOW), 'generalLedger'),
    ).not.toHaveProperty('againstVoucher');
  });

  it('the trial balance shows the group accounts unless the URL turns them off', () => {
    expect(readTrialFilters(new URLSearchParams(), NOW).showGroupAccounts).toBe(true);
    expect(trialQuery(readTrialFilters(new URLSearchParams(), NOW))).not.toHaveProperty(
      'showGroupAccounts',
    );
    const off = readTrialFilters(new URLSearchParams('showGroupAccounts=false'), NOW);
    expect(off.showGroupAccounts).toBe(false);
    expect(trialQuery(off).showGroupAccounts).toBe('false');
  });

  it('with the group accounts hidden the leaves are all shown, not hidden under a parent that is not there', () => {
    const leaf = { account: 'a111', parent: 'g11', isGroup: false, indent: 0 } as TrialRow;
    // A leaf that still names its parent is lost: its parent is not in the answer.
    expect(visibleRows([leaf], new Set())).toEqual([]);
    expect(visibleRows(leavesAsRoots([leaf]), new Set())).toHaveLength(1);
  });

  it('the ageing report counts the age to the report day, or to today when asked', () => {
    const first = readAgingFilters(new URLSearchParams(), 'receivable', NOW);
    expect(first.ageAsOn).toBe('reportDate');
    expect(agingQuery(first)).not.toHaveProperty('ageAsOn');
    const today = readAgingFilters(new URLSearchParams('ageAsOn=today'), 'receivable', NOW);
    expect(today.ageAsOn).toBe('today');
    expect(agingQuery(today).ageAsOn).toBe('today');
  });
});
