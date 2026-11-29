// A1 (docs/design/accounting-audit-b.md, 3 and 4): the filters the reconciliation tool and the reports gained, and the card an
// approved voucher is edited in (the `allow_on_submit` fields).
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { describe, expect, it, vi } from 'vitest';

import { AfterApprovalEditor } from '../../client/components/accounting-document/after-approval-editor.js';
import { AFTER_APPROVAL_FIELDS } from '../../client/components/accounting-document/after-approval-fields.js';
import enUS from '../../client/locales/en-US.js';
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
import packageMetadata from '../../package.json' with { type: 'json' };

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

describe('the card of an approved voucher', () => {
  it('names the same fields as the server accepts', () => {
    expect(Object.fromEntries(
      Object.entries(AFTER_APPROVAL_FIELDS).map(([type, fields]) => [
        type,
        fields.map((field) => field.key),
      ]),
    )).toEqual({
      salesInvoice: ['costCenter', 'poNo', 'poDate', 'additionalDiscountAccount'],
      purchaseInvoice: ['costCenter', 'cashBankAccount', 'writeOffAccount', 'isOpening'],
      paymentEntry: ['costCenter', 'partyName'],
      journalEntry: ['title', 'payToRecdFrom'],
    });
  });

  it('sends only the fields that changed, and starts again from the record after a save', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: [] };
    });
    const saved = vi.fn();
    await renderWithApp(
      <AfterApprovalEditor
        type='journalEntry'
        id='je1'
        record={{ id: 'je1', title: 'Cũ', payToRecdFrom: '' }}
        label={(key) => key}
        onSaved={saved}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
      },
    );
    const user = userEvent.setup();
    // Closed by default: the voucher shows its fields once; the card opens on the person's ask.
    expect(screen.queryByRole('textbox', { name: 'title' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit after approval' }));
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    const title = screen.getByRole('textbox', { name: 'title' });
    await user.clear(title);
    await user.type(title, 'Mới');
    expect((save as HTMLButtonElement).disabled).toBe(false);
    await user.click(save);
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe('documents/journalEntry/records/je1');
    expect(patch?.json).toEqual({ values: { title: 'Mới' } });
    // Saved: the card closes again.
    expect(screen.queryByRole('textbox', { name: 'title' })).toBeNull();
  });
});

describe('the rows of an approved invoice', () => {
  it('sends the cell of a row that changed, under the row’s id, with the save of the card', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: [{ id: 'cc1', name: 'Chính', number: '' }] };
    });
    await renderWithApp(
      <AfterApprovalEditor
        type='salesInvoice'
        id='si1'
        record={{ id: 'si1', costCenter: '' }}
        label={(key) => key}
        rows={[
          {
            table: 'items',
            title: 'Dòng hàng',
            columns: [{ key: 'costCenter', label: 'Cost centre', kind: 'costCenter' }],
            rows: [{ id: 'it1', name: '1. Laptop', values: { costCenter: 'cc1' } }],
          },
        ]}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
      },
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit after approval' }));
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    // The rows are a compact table (R1-B2): the row of the line is the `role=row` that names it.
    const row = Array.from(
      document.querySelectorAll('[data-slot="after-approval-rows"] [role="row"]'),
    ).find((item) => item.textContent?.includes('1. Laptop'))!;
    expect(row).toBeDefined();
    const clear = within(row as HTMLElement).getAllByRole('button').find((b) => /clear|remove|×|xoá/iu.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
    expect(clear).toBeDefined();
    await user.click(clear!);
    expect((save as HTMLButtonElement).disabled).toBe(false);
    await user.click(save);
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe('documents/salesInvoice/records/si1');
    expect(patch?.json).toEqual({
      values: {},
      lines: { items: [{ values: { id: 'it1', costCenter: null } }] },
    });
  });
});
