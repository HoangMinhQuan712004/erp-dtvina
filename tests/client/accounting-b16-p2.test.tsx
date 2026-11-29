// B16 part 2 screens (docs/design/accounting-fields/gd2-bao-cao.md 7 to 9): the 01/GTGT return (figures, an adjustment that needs a
// reason, a typed cell refused at the cell, finalizing with an operation key, an amendment's change), the Day Book that loads
// more pages by cursor, and the ledger check with nothing to report.
import { apiClientToken } from '@nocobase/app-client';
import '@testing-library/jest-dom/vitest';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { AuditPage } from '../../client/pages/accounting/audit/audit-page.js';
import { DayBookPage } from '../../client/pages/accounting/audit/day-book-page.js';
import { VatReturnPage } from '../../client/pages/accounting/vat-return/vat-return-page.js';
import {
  FORM_ROWS,
  entryProblem,
  periodKey,
  readPeriod,
  vatBody,
  type VatIndicator,
} from '../../client/pages/accounting/vat-return/model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const KEYS = [
  ...new Set(FORM_ROWS.flatMap((row) => [row.value, row.tax]).filter((key): key is string => Boolean(key))),
];

function indicator(key: string, value: number, extra: Partial<VatIndicator> = {}): VatIndicator {
  return {
    key,
    code: `[${key}]`,
    section: 'D',
    label: key,
    computed: value,
    adjustment: 0,
    reason: null,
    value,
    source: 'computed',
    ...extra,
  };
}

const figures: Record<string, number> = { '35': 12_657_000, '25': 7_495_000, '36': 5_162_000, '40': 5_162_000, '41': 0 };
const vatResult = (over: Record<string, unknown> = {}) => ({
  kind: 'vatReturn',
  periodKind: 'month',
  year: 2026,
  period: 11,
  amendment: 0,
  from: '2026-11-01',
  to: '2026-11-30',
  indicators: KEYS.map((key) => indicator(key, figures[key] ?? 0)),
  reconciliation: [],
  blockers: [],
  warnings: [],
  review: { note: 'x', items: [] },
  finalized: null,
  base: null,
  sales: { groups: {} },
  ...over,
});

interface Sent {
  readonly path: string;
  readonly key: string | null;
  readonly body: Record<string, unknown>;
}
let sent: Sent[] = [];
let vat: unknown;
let dayBook: (body: Record<string, unknown>) => unknown;
let clean: boolean;

async function render(route: string) {
  return renderWithApp(
    <Routes>
      <Route path='/accounting/reports/vat-return' element={<VatReturnPage />} />
      <Route path='/accounting/reports/day-book' element={<DayBookPage />} />
      <Route path='/accounting/reports/audit-books' element={<AuditPage />} />
    </Routes>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: async (request) => {
        const url = new URL(request.url);
        if (request.method === 'POST') {
          const body = (await request.clone().json()) as Record<string, unknown>;
          sent.push({ path: url.pathname, key: request.headers.get('Idempotency-Key'), body });
          if (url.pathname.endsWith('/vatReturn/finalize'))
            return Response.json({ data: { id: 'r1', result: vat } });
          if (url.pathname.endsWith('/reports/vatReturn')) return Response.json({ data: vat });
          if (url.pathname.endsWith('/reports/dayBook')) return Response.json({ data: dayBook(body) });
          if (url.pathname.endsWith('/reports/voucherBalance'))
            return Response.json({ data: { rows: clean ? [] : [], count: 0 } });
          if (url.pathname.endsWith('/reports/invalidEntries')) return Response.json({ data: { rows: [], count: 0 } });
        }
        if (url.pathname.endsWith('authorization/permissions'))
          return Response.json({ data: { unrestricted: true, permissions: [] } });
        return Response.json({ data: [] });
      },
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
}

beforeEach(() => {
  sent = [];
  vat = vatResult();
  clean = true;
  dayBook = () => ({ vouchers: [], total: { debit: 0, credit: 0, lines: 0 }, nextCursor: null, immutable: false });
});

describe('the 01/GTGT model', () => {
  it('reads the period of the URL and writes it back, a month and a quarter', () => {
    expect(periodKey(readPeriod(new URLSearchParams('period=2026-11')))).toBe('2026-11');
    const quarter = readPeriod(new URLSearchParams('periodKind=quarter&period=2026-Q3'));
    expect(quarter).toEqual({ kind: 'quarter', year: 2026, period: 3 });
    expect(periodKey(quarter)).toBe('2026-Q3');
    const body = vatBody({
      period: quarter,
      amendment: 1,
      costCenters: [],
      manual: { entries: { '42': 5 }, adjustments: {} },
    });
    expect(body).toMatchObject({ periodKind: 'quarter', year: 2026, period: 3, amendment: 1 });
  });

  it('refuses at the cell what the form refuses: a minus, [40b] above [40a], [42] above [41]', () => {
    const by = new Map([
      ['40a', indicator('40a', 100)],
      ['41', indicator('41', 30)],
    ]);
    expect(entryProblem('42', -1, by)).toBe('negative');
    expect(entryProblem('40b', 101, by)).toBe('above40a');
    expect(entryProblem('42', 31, by)).toBe('above41');
    expect(entryProblem('42', 30, by)).toBeNull();
  });
});

describe('the VAT return screen', () => {
  it('shows the figures of the period and keeps the codes with their words', async () => {
    await render('/accounting/reports/vat-return?period=2026-11');
    expect(await screen.findAllByText('5,162,000')).not.toHaveLength(0);
    expect(sent[0]?.body).toMatchObject({ periodKind: 'month', year: 2026, period: 11, amendment: 0 });
    expect(screen.getAllByText(enUS.vatReturn.label['36']).length).toBeGreaterThan(0);
  });

  it('adjusts a row of two figures with ONE button and ONE reason, and sends both adjustments in the next request', async () => {
    const user = userEvent.setup();
    await render('/accounting/reports/vat-return?period=2026-11');
    await screen.findAllByText('5,162,000');
    // One button for [23] and [24] together (the table and the phone card each draw it), never one for each.
    const buttons = [...document.querySelectorAll<HTMLElement>('[data-slot=vat-adjust]')];
    const pair = buttons.find((button) => button.getAttribute('aria-label')?.includes('[23]'));
    expect(pair?.getAttribute('aria-label')).toContain('[24]');
    expect(buttons.filter((button) => button.getAttribute('aria-label')?.includes('[24]')).every((button) => button.getAttribute('aria-label')?.includes('[23]'))).toBe(true);
    await user.click(pair as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Adjustment of [23]'), '1000');
    await user.type(within(dialog).getByLabelText('Adjustment of [24]'), '80');
    await user.click(within(dialog).getByRole('button', { name: enUS.vatReturn.adjust.save }));
    // No reason: the dialog stays and says so.
    expect(await within(dialog).findByText(enUS.vatReturn.adjust.reasonRequired)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(enUS.vatReturn.adjust.reason), 'Late invoice');
    await user.click(within(dialog).getByRole('button', { name: enUS.vatReturn.adjust.save }));
    await waitFor(() => {
      const last = sent.at(-1)?.body.manual as { adjustments: Record<string, { amount: number; reason: string }> } | undefined;
      expect(last?.adjustments).toEqual({
        '23': { amount: 1000, reason: 'Late invoice' },
        '24': { amount: 80, reason: 'Late invoice' },
      });
    });
  });

  it('finalizes behind a confirmation, once, with one operation key', async () => {
    const user = userEvent.setup();
    await render('/accounting/reports/vat-return?period=2026-11');
    await screen.findAllByText('5,162,000');
    await user.click(await screen.findByRole('button', { name: enUS.vatReturn.finalize.button }));
    const box = await screen.findByRole('alertdialog');
    await user.click(within(box).getByRole('button', { name: enUS.vatReturn.finalize.confirm }));
    await waitFor(() => expect(sent.filter((row) => row.path.endsWith('/vatReturn/finalize'))).toHaveLength(1));
    const call = sent.find((row) => row.path.endsWith('/vatReturn/finalize'));
    expect(call?.key).toBeTruthy();
    expect(call?.body).toMatchObject({ year: 2026, period: 11 });
  });

  it('does not offer to finalize while an invoice has a rate the form cannot declare', async () => {
    vat = vatResult({ blockers: [{ code: 'ACCOUNTING_VAT_RETURN_OTHER_RATE' }] });
    await render('/accounting/reports/vat-return?period=2026-11');
    expect(await screen.findByText(enUS.vatReturn.blocked.title)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: enUS.vatReturn.finalize.button })).toBeDisabled();
  });

  it('says the change from the earlier filing and suggests [38] for a rise', async () => {
    vat = vatResult({
      amendment: 1,
      base: { id: 'b', amendment: 0, indicators: { '43': 100 }, delta43: 250 },
    });
    await render('/accounting/reports/vat-return?period=2026-11&amendment=1');
    expect(await screen.findByText(/Suggested \[38\] increase: 250/u)).toBeInTheDocument();
  });
});

const voucher = (no: string, debit: number) => ({
  voucherType: 'salesInvoice',
  voucherNo: no,
  voucherNumber: `HD-${no}`,
  postingDate: '2026-11-03',
  debit,
  credit: debit,
  lines: [
    { id: `${no}-1`, account: 'a1', accountNumber: '131', accountName: 'Phải thu', partyType: null, party: null, remarks: null, debit, credit: 0, against: null, costCenter: null, reversal: false },
    { id: `${no}-2`, account: 'a2', accountNumber: '511', accountName: 'Doanh thu', partyType: null, party: null, remarks: null, debit: 0, credit: debit, against: null, costCenter: null, reversal: false },
  ],
});

describe('the Day Book', () => {
  it('reads a page by number, asks the next page with the cursor of the last, and says the total of the whole period', async () => {
    const total = { debit: 300, credit: 300, lines: 4, vouchers: 150 };
    dayBook = (body) =>
      body.page === 2
        ? { vouchers: [voucher('2', 200)], total, nextCursor: null, page: 2, immutable: false }
        : { vouchers: [voucher('1', 100)], total, nextCursor: 'c1', page: 1, immutable: false };
    const user = userEvent.setup();
    await render('/accounting/reports/day-book?from=2026-11-01&to=2026-11-30');
    expect(await screen.findAllByText(/HD-1/u)).not.toHaveLength(0);
    expect(screen.queryByText(/HD-2/u)).toBeNull();
    // No "Load more" anywhere: the pages are numbered.
    expect(screen.queryByRole('button', { name: /Load more/u })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Page 2' }));
    expect(await screen.findAllByText(/HD-2/u)).not.toHaveLength(0);
    const asked = sent.filter((row) => row.path.endsWith('/reports/dayBook'));
    expect(asked.some((row) => row.body.page === 2 && row.body.cursor === 'c1')).toBe(true);
    expect(screen.getAllByText('300').length).toBeGreaterThan(0);
  });

  it('draws no column of the party or the description when no line of the page has one', async () => {
    dayBook = () => ({
      vouchers: [voucher('1', 100)],
      total: { debit: 100, credit: 100, lines: 2, vouchers: 1 },
      nextCursor: null,
      page: 1,
      immutable: false,
    });
    await render('/accounting/reports/day-book?from=2026-11-01&to=2026-11-30');
    expect(await screen.findAllByText(/HD-1/u)).not.toHaveLength(0);
    expect(screen.queryByRole('columnheader', { name: enUS.auditBooks.col.party })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: enUS.auditBooks.col.remarks })).toBeNull();
  });
});

describe('the ledger check', () => {
  it('says the books agree when there is nothing to report, on each tab', async () => {
    const user = userEvent.setup();
    await render('/accounting/reports/audit-books?from=2026-11-01&to=2026-11-30');
    expect(await screen.findByText(enUS.auditBooks.clean.title)).toBeInTheDocument();
    expect(screen.getByText(enUS.auditBooks.clean.balance)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: enUS.auditBooks.tab.invalid }));
    expect(await screen.findByText(enUS.auditBooks.clean.invalid)).toBeInTheDocument();
  });
});
