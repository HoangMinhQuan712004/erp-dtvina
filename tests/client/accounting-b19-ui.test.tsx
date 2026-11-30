// U-B19: the Chạy phân bổ form with what its run booked (the periods, each with its invoice). ERPNext has no run log, no "Chạy ngay"
// and no list of failed rows: those screens are gone.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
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

const RUN = {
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

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path.startsWith('accounting/processDeferred/')) return { data: RUN };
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
      expect.objectContaining({ path: expect.stringContaining('processDeferred/') }),
    );
    expect(user).toBeDefined();
  });

  it('shows what an approved run booked: the period by its invoice number, and no run log or failed-row list', async () => {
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
    expect(await screen.findByText('HDB-2026-00001')).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/processDeferred/pd-1/bookings' }),
    );
    expect(document.querySelector('[data-slot="deferred-run-errors"]')).toBeNull();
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
      expect.objectContaining({ path: 'accounting/processDeferred/pd-1/bookings' }),
    );
  });
});
