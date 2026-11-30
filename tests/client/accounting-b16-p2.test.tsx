// B16 part 2 screens (docs/design/accounting-fields/gd2-bao-cao.md 7 to 9): the 01/GTGT return (figures, a typed cell refused at the
// cell, [22] typed over the carried figure, no filing and no adjustment), the Day Book that loads
// more pages by cursor, and the ledger check with nothing to report.
import { apiClientToken } from '@nocobase/app-client';
import '@testing-library/jest-dom/vitest';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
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
  from: '2026-11-01',
  to: '2026-11-30',
  indicators: KEYS.map((key) => indicator(key, figures[key] ?? 0)),
  warnings: [],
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
      costCenters: [],
      manual: { entries: { '42': 5 } },
    });
    expect(body).toMatchObject({ periodKind: 'quarter', year: 2026, period: 3 });
    expect(body).not.toHaveProperty('amendment');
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
    expect(sent[0]?.body).toMatchObject({ periodKind: 'month', year: 2026, period: 11 });
    expect(screen.getAllByText(enUS.vatReturn.label['36']).length).toBeGreaterThan(0);
  });

  it('has no adjustment button, no filing button and no amendment: the form is only read and typed into', async () => {
    await render('/accounting/reports/vat-return?period=2026-11');
    await screen.findAllByText('5,162,000');
    expect(document.querySelector('[data-slot=vat-adjust]')).toBeNull();
    expect(screen.queryByRole('button', { name: /finalize|chốt/iu })).toBeNull();
    expect(screen.queryByText(/amendment/iu)).toBeNull();
  });

  it('types [22] over the carried figure and sends it as an entry', async () => {
    const user = userEvent.setup();
    vat = vatResult({
      indicators: KEYS.map((key) =>
        indicator(key, figures[key] ?? 0, key === '22' ? { source: 'previous' } : {}),
      ),
    });
    await render('/accounting/reports/vat-return?period=2026-11');
    await screen.findAllByText('5,162,000');
    const box = (await screen.findAllByLabelText('[22]'))[0] as HTMLElement;
    await user.clear(box);
    await user.type(box, '7000');
    await waitFor(() => {
      const last = sent.at(-1)?.body.manual as { entries: Record<string, number> } | undefined;
      expect(last?.entries).toEqual({ '22': 7000 });
    });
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
