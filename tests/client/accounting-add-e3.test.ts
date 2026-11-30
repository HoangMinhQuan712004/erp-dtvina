import { describe, expect, it } from 'vitest';

import {
  assetLedgerTo,
  depreciationEntryTo,
  showsAccountingLedger,
  showsDepreciationEntry,
} from '../../client/pages/accounting/assets/entry-links';
import {
  newRequestTo,
  ticked,
} from '../../client/pages/accounting/payment-request/request-flow';

// add-e3: the buttons of an asset card (asset.js `refresh`) and the question of a payment request.
describe('Create > Depreciation Entry', () => {
  const base = {
    approved: true,
    assetStatus: 'submitted',
    calculateDepreciation: false,
    canCreateEntry: true,
  };
  it('shows only for an approved card that does not calculate its depreciation', () => {
    expect(showsDepreciationEntry(base)).toBe(true);
    expect(showsDepreciationEntry({ ...base, calculateDepreciation: true })).toBe(false);
    expect(showsDepreciationEntry({ ...base, calculateDepreciation: 'true' })).toBe(false);
    expect(showsDepreciationEntry({ ...base, approved: false })).toBe(false);
  });
  it('shows in the three live statuses and in no other', () => {
    for (const status of ['submitted', 'partiallyDepreciated', 'fullyDepreciated'])
      expect(showsDepreciationEntry({ ...base, assetStatus: status })).toBe(true);
    for (const status of ['scrapped', 'sold', 'outOfOrder', 'capitalized', 'draft'])
      expect(showsDepreciationEntry({ ...base, assetStatus: status })).toBe(false);
  });
  it('needs the right to make a journal entry and opens its form from the card', () => {
    expect(showsDepreciationEntry({ ...base, canCreateEntry: false })).toBe(false);
    expect(depreciationEntryTo('/accounting/journal-entries/new', 'a b')).toBe(
      '/accounting/journal-entries/new?fromAsset=a%20b',
    );
  });
});

describe('View > Accounting Ledger', () => {
  const base = {
    approved: true,
    assetStatus: 'submitted',
    assetType: 'existingAsset',
    hasPurchaseInvoice: true,
    enableCwipAccounting: true,
    canOpenLedger: true,
  };
  it('follows should_show_accounting_ledger', () => {
    expect(showsAccountingLedger(base)).toBe(true);
    // The category keeps no capital work in progress.
    expect(showsAccountingLedger({ ...base, enableCwipAccounting: false })).toBe(false);
    expect(showsAccountingLedger({ ...base, assetStatus: 'capitalized' })).toBe(false);
    // An existing or component card with no purchase invoice made no entry.
    expect(showsAccountingLedger({ ...base, hasPurchaseInvoice: false })).toBe(false);
    expect(
      showsAccountingLedger({ ...base, hasPurchaseInvoice: false, assetType: 'compositeAsset' }),
    ).toBe(true);
    expect(
      showsAccountingLedger({
        ...base,
        hasPurchaseInvoice: false,
        assetType: 'compositeComponent',
      }),
    ).toBe(false);
    expect(showsAccountingLedger({ ...base, canOpenLedger: false })).toBe(false);
  });
  it('opens the general ledger on the card and the day it is available for use', () => {
    expect(
      assetLedgerTo('/accounting/reports/general-ledger', {
        id: 'abc',
        availableForUseDate: '2026-03-01',
      }),
    ).toBe(
      '/accounting/reports/general-ledger?voucher=abc&from=2026-03-01&to=2026-03-01',
    );
    expect(
      assetLedgerTo('/x', { id: 'abc', availableForUseDate: null }),
    ).toBe('/x?voucher=abc');
  });
});

describe('Payment request from an invoice', () => {
  const items = ['a', 'b', 'c'].map((id) => ({
    id,
    paymentTerm: id,
    dueDate: '2026-12-01',
    paymentAmount: 10,
    currency: 'VND',
  }));
  it('starts with every row ticked and drops the ones the person unticks', () => {
    expect(ticked(items, new Set())).toEqual(['a', 'b', 'c']);
    expect(ticked(items, new Set(['b']))).toEqual(['a', 'c']);
    expect(ticked(items, new Set(['a', 'b', 'c']))).toEqual([]);
  });
  it('opens the unsaved form with the invoice and the rows chosen', () => {
    expect(newRequestTo('salesInvoice', 'i 1', [])).toBe(
      '/accounting/payment-requests/new?fromInvoice=salesInvoice:i%201',
    );
    expect(newRequestTo('purchaseInvoice', 'i1', ['a', 'b'])).toBe(
      '/accounting/payment-requests/new?fromInvoice=purchaseInvoice:i1&schedules=a%2Cb',
    );
  });
});
