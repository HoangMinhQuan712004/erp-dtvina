// Frappe's `allow_on_submit` on an approved voucher: the fields the doctype marks are inputs in the view itself, nothing else
// is, and the primary button reads "Update" once one changed (client/components/accounting-document/allow-on-submit.tsx).
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { describe, expect, it, vi } from 'vitest';

import {
  allowCellDetails,
  AllowOnSubmitProvider,
  AllowUpdateBar,
} from '../../client/components/accounting-document/allow-on-submit.js';
import { useAllowOnSubmit } from '../../client/components/accounting-document/allow-on-submit-context.js';
import { allowMeta } from '../../client/components/accounting-document/allow-on-submit-meta.js';
import { ALLOW_ON_SUBMIT_FIELDS } from '../../client/components/accounting-document/allow-on-submit-fields.js';
import { DocMeta } from '../../client/components/document-form/doc-view.js';
import { authorizationServices } from './authorization-services.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const options = (fetch: ReturnType<typeof answerApi>) => ({
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: enUS },
  fetch,
  services: authorizationServices,
});

/** What a view does with the context: the head meta with the editable fields as inputs, and the bar. */
function View({
  rows,
}: {
  readonly rows?: readonly { id: string; values: Record<string, string> }[];
}) {
  const allow = useAllowOnSubmit();
  return (
    <>
      <DocMeta
        items={allowMeta(
          [{ key: 'party', label: 'Party', value: 'Khách A' }],
          allow,
        )}
      />
      {rows?.map((row) => (
        <div key={row.id}>
          {allowCellDetails(
            allow,
            'items',
            row,
            (column) => `${column} of ${row.id}`,
            () => '',
          ).map((detail) => (
            <div key={detail.key}>{detail.node}</div>
          ))}
        </div>
      ))}
      <AllowUpdateBar />
    </>
  );
}

// The project (and, added after it by the provider, each accounting dimension in use): `allow_on_submit` in both invoices and their
// item and tax tables.
const CELLS = ['project'];

describe('the fields ERPNext marks allow_on_submit', () => {
  it('are the ones the server accepts on an approved voucher', () => {
    expect(
      Object.fromEntries(
        Object.entries(ALLOW_ON_SUBMIT_FIELDS).map(([type, spec]) => [
          type,
          {
            head: spec.head.map((field) => field.key),
            lines: Object.fromEntries(
              Object.entries(spec.lines).map(([table, fields]) => [
                table,
                fields.map((field) => field.key),
              ]),
            ),
          },
        ]),
      ),
    ).toEqual({
      salesInvoice: {
        head: ['costCenter', 'poNo', 'poDate', 'additionalDiscountAccount', ...CELLS],
        lines: {
          items: ['incomeAccount', 'costCenter', 'discountAccount', 'serviceStopDate', ...CELLS],
          taxes: ['accountHead', 'costCenter', ...CELLS],
        },
      },
      purchaseInvoice: {
        head: [
          'costCenter',
          'cashBankAccount',
          'writeOffAccount',
          'isOpening',
          'importVatPaidDate',
          'importTaxReceiptNo',
          ...CELLS,
        ],
        lines: {
          items: ['expenseAccount', 'costCenter', 'serviceStopDate', ...CELLS],
          taxes: ['accountHead', 'costCenter', ...CELLS],
        },
      },
      paymentEntry: { head: ['costCenter', 'partyName'], lines: { deductions: ['costCenter'] } },
      journalEntry: { head: ['title', 'payToRecdFrom'], lines: { accounts: ['costCenter'] } },
    });
  });
});

describe('an approved voucher in view', () => {
  it('shows the editable fields as inputs, offers "Update" only once one changed, and sends only that field', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: [] };
    });
    const saved = vi.fn();
    await renderWithApp(
      <AllowOnSubmitProvider
        type='journalEntry'
        record={{ id: 'je1', title: 'Cũ', payToRecdFrom: '' }}
        label={(key) => key}
        onSaved={saved}
      >
        <View />
      </AllowOnSubmitProvider>,
      options(answerApi(api)),
    );
    const user = userEvent.setup();
    // The field is an input right away: no card, no "Edit after approval" button, no Update until something changed.
    expect(screen.queryByRole('button', { name: /after approval/iu })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
    const title = screen.getByRole('textbox', { name: 'title' });
    await user.clear(title);
    await user.type(title, 'Mới');
    await user.click(screen.getByRole('button', { name: /^Update/u }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe('documents/journalEntry/records/je1');
    expect(patch?.json).toEqual({ values: { title: 'Mới' } });
  });

  it('draws no input outside an approved voucher', async () => {
    await renderWithApp(
      <AllowOnSubmitProvider
        type='journalEntry'
        record={{ id: 'je1', title: 'Cũ' }}
        label={(key) => key}
        enabled={false}
      >
        <View />
      </AllowOnSubmitProvider>,
      options(answerApi(vi.fn(() => ({ data: [] })))),
    );
    expect(screen.queryByRole('textbox', { name: 'title' })).toBeNull();
  });

  it('sends the cell of a row that changed, under the row’s id', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: [{ id: 'cc1', name: 'Chính', number: '' }] };
    });
    const rows = [{ id: 'it1', values: { costCenter: 'cc1' } }];
    await renderWithApp(
      <AllowOnSubmitProvider
        type='salesInvoice'
        record={{ id: 'si1', costCenter: '' }}
        label={(key) => key}
        lines={{ items: rows }}
      >
        <View rows={rows} />
      </AllowOnSubmitProvider>,
      options(answerApi(api)),
    );
    const user = userEvent.setup();
    const cell = screen.getByText('costCenter of it1').closest('div')!;
    const clear = within(cell)
      .getAllByRole('button')
      .find((button) =>
        /clear|remove|×|xoá/iu.test(
          button.getAttribute('aria-label') ?? button.textContent ?? '',
        ),
      );
    expect(clear).toBeDefined();
    await user.click(clear!);
    await user.click(screen.getByRole('button', { name: /^Update/u }));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PATCH')).toBe(true),
    );
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe('documents/salesInvoice/records/si1');
    expect(patch?.json).toEqual({
      values: {},
      lines: { items: [{ values: { id: 'it1', costCenter: null } }] },
    });
  });
});
