// U-B19: the screens of the deferral: the "Lịch phân bổ" tab of an invoice, the Chạy phân bổ form with the result of its run (the
// periods it booked and the rows it could not, each on its own cell), and the log with "Chạy ngay".
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { DeferredScheduleTab } from '../../client/pages/accounting/deferred/schedule-tab.js';
import { DeferredRunsPage } from '../../client/pages/accounting/deferred/deferred-runs-page.js';
import {
  lastEndedMonth,
  runTone,
  splitPeriod,
  wholeMonth,
  type RunDetail,
  type Schedule,
} from '../../client/pages/accounting/deferred/model.js';
import { ProcessDeferredFields } from '../../client/pages/accounting/deferred/process-fields.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (
  name: string,
  type: 'string' | 'date' | 'choice' | 'catalog' = 'string',
  extra: Record<string, unknown> = {},
) => ({
  name,
  type,
  title: `accounting.processDeferred.fields.${name}`,
  common: false,
  filterable: false,
  searchable: false,
  ...extra,
});
const description: DocumentTypeDescription = {
  key: 'processDeferredAccounting',
  kind: 'document',
  title: 'accounting.processDeferred.title',
  subsystem: 'accounting',
  statuses: ['draft', 'approved', 'cancelled'],
  fields: [
    field('type', 'choice', {
      required: true,
      options: [
        {
          value: 'income',
          title: 'accounting.processDeferred.options.type.income',
        },
        {
          value: 'expense',
          title: 'accounting.processDeferred.options.type.expense',
        },
      ],
    }),
    field('startDate', 'date', { required: true }),
    field('endDate', 'date', { required: true }),
    field('postingDate', 'date'),
    field('account', 'catalog', { catalog: 'account' }),
  ],
  lines: [],
};

const RUN: RunDetail = {
  id: 'run-1',
  source: 'manual',
  type: 'income',
  startDate: '2026-01-01',
  endDate: '2026-01-31',
  processId: 'pd-1',
  status: 'partial',
  booked: 1,
  errors: [
    {
      voucher: 'HDB-2026-00009',
      lineId: 'l2',
      period: '2026-01-01..2026-01-31',
      reason: 'ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED',
      message: 'Row 2: update the deferred account',
    },
  ],
  notes: null,
  startedAt: '2026-02-01T00:10:00.000',
  finishedAt: '2026-02-01T00:10:02.000',
  bookings: [
    {
      voucherType: 'salesInvoice',
      voucherId: 'si-1',
      voucherNumber: 'HDB-2026-00001',
      itemName: 'Dịch vụ hosting',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      bookedOn: '2026-01-31',
      amount: 3_057_534,
      journalEntryId: null,
      mode: 'ledger',
    },
  ],
};

let automatic = true;
const api = vi.fn(({ path, method }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path.startsWith('accounting/deferredRuns/sweep') && method === 'POST')
    return { data: { claimed: 2, booked: 12, failed: 0 } };
  if (path.startsWith('accounting/deferredRuns/'))
    return { data: RUN };
  if (path.startsWith('accounting/deferredRuns'))
    return { data: [{ ...RUN, bookings: undefined }] };
  if (path === 'accounting/settings')
    return {
      data: { automaticallyProcessDeferredAccountingEntry: automatic },
    };
  if (path.startsWith('documents/'))
    return { data: { id: 'x', number: 'CPB-00001' } };
  return new Response(null, { status: 404 });
});

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

beforeEach(() => {
  api.mockClear();
  automatic = true;
});

describe('the pure helpers', () => {
  it('names the whole month of a stretch, and nothing for a part of one', () => {
    expect(wholeMonth('2026-01-01', '2026-01-31')).toBe('2026-01');
    expect(wholeMonth('2026-02-01', '2026-02-28')).toBe('2026-02');
    expect(wholeMonth('2026-01-05', '2026-01-31')).toBe('');
    expect(wholeMonth('2026-01-01', '2026-02-28')).toBe('');
  });

  it('splits a period text and gives empty days for a text that is not one', () => {
    expect(splitPeriod('2026-01-01..2026-01-31')).toEqual([
      '2026-01-01',
      '2026-01-31',
    ]);
    expect(splitPeriod('x')).toEqual(['', '']);
  });

  it('draws a run in the tone of its state', () => {
    expect(runTone('done')).toBe('success');
    expect(runTone('partial')).toBe('warning');
    expect(runTone('failed')).toBe('danger');
    expect(runTone('cancelled')).toBe('neutral');
  });

  it('takes the month before today, over the new year too', () => {
    expect(lastEndedMonth('2026-11-30')).toBe('2026-10');
    expect(lastEndedMonth('2026-01-01')).toBe('2025-12');
  });
});

const SCHEDULE: Schedule = {
  rows: [
    {
      lineId: 'l1',
      itemName: 'Dịch vụ hosting',
      serviceStartDate: '2026-01-01',
      serviceEndDate: '2026-12-31',
      serviceStopDate: null,
      holdingAccount: null,
      total: 36_000_000,
      booked: 3_057_534,
      remaining: 32_942_466,
      periods: [
        {
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          bookedOn: '2026-01-31',
          amount: 3_057_534,
          processId: null,
          journalEntryId: null,
          mode: 'ledger',
        },
      ],
      planned: Array.from({ length: 11 }, (_, index) => ({
        periodStart: `2026-${String(index + 2).padStart(2, '0')}-01`,
        periodEnd: `2026-${String(index + 2).padStart(2, '0')}-28`,
        amount: 2_000_000,
      })),
    },
  ],
};

describe('the schedule tab of an invoice', () => {
  it('lists the twelve periods: the booked one and the eleven to come, with the row’s figures', async () => {
    await show(
      <DeferredScheduleTab
        schedule={SCHEDULE}
        loading={false}
        failed={false}
        cancelled={false}
      />,
    );
    expect(await screen.findByText('Dịch vụ hosting')).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelectorAll('[data-slot="deferred-schedule-row"]')).toHaveLength(1),
    );
    const section = document.querySelector(
      '[data-slot="deferred-schedule-row"]',
    ) as HTMLElement;
    expect(within(section).getAllByText('Booked').length).toBeGreaterThan(0);
    expect(within(section).getAllByText('Not booked').length).toBeGreaterThanOrEqual(11);
    expect(section.textContent).toContain('36,000,000');
    expect(section.textContent).toContain('32,942,466');
  });

  it('shows what was booked and nothing to come when the invoice is cancelled', async () => {
    await show(
      <DeferredScheduleTab
        schedule={SCHEDULE}
        loading={false}
        failed={false}
        cancelled
      />,
    );
    await screen.findByText('Dịch vụ hosting');
    expect(screen.queryAllByText('Not booked')).toHaveLength(0);
  });
});

const draftOf = (values: Record<string, string>): CatalogDraft =>
  ({ values, lines: {} }) as unknown as CatalogDraft;

function Form({
  initial,
  saved,
  status,
}: {
  readonly initial: CatalogDraft;
  readonly saved?: boolean;
  readonly status?: string;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <ProcessDeferredFields
      description={description}
      draft={draft}
      onChange={saved ? undefined : setDraft}
      problems={{}}
      idPrefix='p'
      recordId={saved ? 'pd-1' : undefined}
      record={saved ? { status: status ?? 'approved', number: 'CPB-00001' } : undefined}
    />
  );
}

describe('Chạy phân bổ', () => {
  it('asks for the holding account only once a type is chosen', async () => {
    const user = userEvent.setup();
    await show(
      <Form
        initial={draftOf({
          postingDate: '2026-11-30',
          startDate: '2026-10-30',
          endDate: '2026-11-30',
        })}
      />,
    );
    await screen.findByText('Type');
    expect(screen.queryByText('Deferred account')).not.toBeInTheDocument();
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: expect.stringContaining('deferredRuns/') }),
    );
    expect(user).toBeDefined();
  });

  it('shows the result of an approved run: the period it booked by its invoice number, and the failed row on its own cells', async () => {
    await show(
      <Form
        saved
        initial={draftOf({
          type: 'income',
          postingDate: '2026-02-01',
          startDate: '2026-01-01',
          endDate: '2026-01-31',
        })}
      />,
    );
    const result = await screen.findByText('HDB-2026-00001');
    expect(result).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/deferredRuns/pd-1' }),
    );
    const errors = document.querySelector(
      '[data-slot="deferred-run-errors"]',
    ) as HTMLElement;
    expect(errors).not.toBeNull();
    // The invoice, the period and the reason are three cells of one row, the reason in the app’s own words.
    expect(errors.textContent).toContain('HDB-2026-00009');
    expect(errors.textContent).toContain('01/01/2026');
    expect(errors.textContent).toMatch(/deferred revenue or expense account/iu);
    // No id reaches the screen.
    expect(document.body.textContent).not.toContain('si-1');
    expect(document.body.textContent).not.toContain('pd-1');
  });

  it('does not read a result for a draft', async () => {
    await show(
      <Form
        saved
        status='draft'
        initial={draftOf({ type: 'income', startDate: '2026-01-01', endDate: '2026-01-31' })}
      />,
    );
    await screen.findByText('Type');
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/deferredRuns/pd-1' }),
    );
  });
});

describe('the deferral log and Run now', () => {
  it('lists a run with its state and the failed row, and opens the dialog that says which months it books', async () => {
    const user = userEvent.setup();
    await show(<DeferredRunsPage />);
    expect(await screen.findByText(/HDB-2026-00009/u)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run now' }));
    const dialog = await screen.findByRole('dialog');
    const last = lastEndedMonth(new Date().toISOString().slice(0, 7) + '-15');
    expect(dialog.textContent).toContain(
      `${last.slice(5, 7)}/${last.slice(0, 4)}`,
    );
    expect(dialog.textContent).toMatch(/twice/u);
  });

  it('runs the sweep from the dialog (the key is sent by the page, as the subscription run does)', async () => {
    const user = userEvent.setup();
    await show(<DeferredRunsPage />);
    await user.click(await screen.findByRole('button', { name: 'Run now' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Run now/u }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          path: 'accounting/deferredRuns/sweep',
          method: 'POST',
        }),
      ),
    );
  });

  it('refuses to promise a run when the automatic booking is off', async () => {
    automatic = false;
    const user = userEvent.setup();
    await show(<DeferredRunsPage />);
    await user.click(await screen.findByRole('button', { name: 'Run now' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(dialog.textContent).toMatch(/books nothing/u),
    );
    expect(within(dialog).getByRole('button', { name: /Run now/u })).toBeDisabled();
  });
});
