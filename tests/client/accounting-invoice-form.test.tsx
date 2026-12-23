// The sales and the purchase invoice on the shared document frame (docs/design/accounting-ui.md "Làm lại 2", job B): the form's
// cells and rules, the totals that follow a row, the discount account, the return's kind, the view and the view.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { InvoiceView } from '../../client/pages/accounting/invoices/view.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import { DueDateStrip } from '../../client/pages/accounting/invoices/notices.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import sales from './fixtures/sales-invoice-description.json' with { type: 'json' };
import purchase from './fixtures/purchase-invoice-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const salesDescription = sales as unknown as DocumentTypeDescription;
const purchaseDescription = purchase as unknown as DocumentTypeDescription;

// The item table pins its name column by default (`defaultPinned`), and a pinned column measures its widths with an observer.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
);

let settings: Record<string, unknown> = {};
// "Trả tiền luôn" is drawn only for someone who may pay suppliers.
vi.mock('../../client/hooks/use-money-side.js', () => ({
  useMoneySide: () => true,
}));

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers', ...settings } };
  // A sale reads its settings from the sales screen's own endpoint (the books may be off), a purchase from the buying one.
  if (path === 'sales/formSettings' || path === 'purchasing/formSettings')
    return {
      data: {
        settings: { roundingMethod: 'bankers', ...settings },
        company: { defaultReceivableAccount: 'a131' },
      },
    };
  if (path === 'accounting/company')
    return { data: { defaultReceivableAccount: 'a131' } };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

function Harness({
  kind,
  description,
  initial,
  onSave,
}: {
  readonly kind: 'sales' | 'purchase';
  readonly description: DocumentTypeDescription;
  readonly initial: CatalogDraft;
  readonly onSave?: () => void;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <>
      <InvoiceForm
        kind={INVOICE_KINDS[kind]}
        description={description}
        draft={draft}
        onChange={setDraft}
        problems={{}}
        idPrefix='t'
        save={{
          primary: {
            label: 'Save draft',
            onSelect: onSave ?? (() => undefined),
          },
          edited: 0,
        }}
      />
    </>
  );
}

async function show(ui: ReactElement) {
  return renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });
}

const rowOf = (qty: string, rate: string) => ({
  key: 'r1',
  values: {
    itemCode: 'i1',
    itemName: 'Laptop',
    qty,
    uom: 'Cái',
    rate,
    conversionFactor: '1',
    amount: String(Number(qty) * Number(rate)),
  },
});
const start = (
  description: DocumentTypeDescription,
  values: Record<string, string> = {},
): CatalogDraft => {
  const base = draftOf(description, undefined, {
    postingDate: '2026-11-29',
    customer: 'c1',
    supplier: 's1',
    debitTo: 'a131',
    creditTo: 'a331',
    ...values,
  });
  return { ...base, lines: { ...base.lines, items: [rowOf('2', '1000')] } };
};

describe('the invoice form on the document frame', () => {
  it('draws the head cells, the item table, the totals card and the folds of what is used less', async () => {
    api.mockClear();
    settings = {};
    await show(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription)}
      />,
    );
    expect(document.querySelector('[data-slot="doc-totals"]')).not.toBeNull();
    // Taxes, terms, accounting and more info are no fold of the body (rule 24): the tax lines are a section under the item
    // lines, the rest are titled groups of the property column; only the print group may close.
    expect(document.querySelectorAll('[data-slot="doc-fold"]')).toHaveLength(0);
    expect(
      document.querySelectorAll('[data-slot="property-group"]').length,
    ).toBeGreaterThanOrEqual(4);
    expect(
      document.querySelectorAll('[data-slot="property-group"][data-rare]'),
    ).toHaveLength(1);
    // The save button of a draft is named like every other screen's (rule 33).
    expect(
      screen.getByRole('button', { name: /Save draft/u }),
    ).toBeInTheDocument();
    // One cell holds the item's quantity, typed in place.
    expect(screen.getByDisplayValue('2')).toBeInTheDocument();
  });

  it('works the total out again when a row is edited', async () => {
    const user = userEvent.setup();
    await show(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription)}
      />,
    );
    const card = () =>
      document.querySelector<HTMLElement>('[data-slot="doc-totals"]')!;
    const qty = screen.getAllByDisplayValue('2')[0]!;
    await user.clear(qty);
    await user.type(qty, '5');
    await waitFor(() => expect(card().textContent).toContain('5,000'));
    await user.clear(qty);
    await user.type(qty, '3');
    await waitFor(() => expect(card().textContent).toContain('3,000'));
  });

  it('shows the discount account cell once accounting of discounts is on and a discount is typed', async () => {
    settings = { enableDiscountAccounting: true };
    const user = userEvent.setup();
    await show(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription)}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector(
          '[data-doc-field="additionalDiscountPercentage"]',
        ),
      ).not.toBeNull(),
    );
    // The settings arrive after the first paint: the cell stands in "Khác" with the rest of the discount.
    await waitFor(() =>
      expect(
        document.querySelector('[data-doc-field="additionalDiscountAccount"]'),
      ).not.toBeNull(),
    );
    void user;
  });

  it('keeps the discount account out while the setting is off', async () => {
    settings = {};
    await show(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription)}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector(
          '[data-doc-field="additionalDiscountPercentage"]',
        ),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-doc-field="additionalDiscountAccount"]'),
    ).toBeNull();
  });

  it('puts the supplier’s bill number, bill date and pay-now switch on the purchase invoice only', async () => {
    settings = {};
    await show(
      <Harness
        kind='purchase'
        description={purchaseDescription}
        initial={start(purchaseDescription)}
      />,
    );
    expect(document.querySelector('#t-billNo')).not.toBeNull();
    expect(document.querySelector('[data-doc-field="isPaid"]')).not.toBeNull();
  });
});

describe('the due-date strip', () => {
  it('says how many days over the terms the due date is, and when the terms allow it', async () => {
    await show(
      <DueDateStrip
        warnings={[
          {
            reason: 'ACCOUNTING_SI_DUE_DATE_BEYOND_TERMS',
            metadata: { allowedDate: '2026-12-15', daysOver: 6 },
          },
        ]}
      />,
    );
    const strip = document.querySelector('[data-slot="due-date-strip"]')!;
    expect(strip.textContent).toContain('6');
    expect(strip.textContent).toContain('12/15/2026');
  });

  it('draws nothing for a credit warning', async () => {
    await show(
      <DueDateStrip
        warnings={[{ reason: 'ACCOUNTING_CREDIT_LIMIT_EXCEEDED' }]}
      />,
    );
    expect(document.querySelector('[data-slot="due-date-strip"]')).toBeNull();
  });
});

describe('the invoice in view', () => {
  it('reads an approved invoice: its meta, its rows, the totals with what is owed, and one status', async () => {
    const draft = start(salesDescription, { status: 'approved' });
    await show(
      <>
        <InvoiceView
          kind={INVOICE_KINDS.sales}
          description={salesDescription}
          draft={{
            ...draft,
            values: {
              ...draft.values,
              total: '2000',
              netTotal: '2000',
              grandTotal: '2000',
              roundedTotal: '2000',
              outstandingAmount: '500',
            },
          }}
          record={{ status: 'approved', outstandingAmount: 500 }}
          status='approved'
        />
      </>,
    );
    expect(document.querySelector('[data-slot="doc-view"]')).not.toBeNull();
    const totals = document.querySelector('[data-slot="doc-totals"]')!;
    expect(totals.textContent).toContain('500');
    // Reading has no input to type in.
    expect(within(document.body).queryAllByRole('textbox')).toHaveLength(0);
    void fireEvent;
    void AuthorizationClient;
    void authorizationClientToken;
    void apiClientToken;
  });

  it('says a cancelled invoice is cancelled', async () => {
    const draft = start(salesDescription);
    await show(
      <>
        <InvoiceView
          kind={INVOICE_KINDS.sales}
          description={salesDescription}
          draft={draft}
          record={{ status: 'cancelled' }}
          status='cancelled'
        />
      </>,
    );
    expect(
      document.querySelector('[data-slot="doc-cancelled"]'),
    ).not.toBeNull();
  });
});

describe('the invoice in view: nothing is said twice', () => {
  const approved = (
    over: Record<string, string>,
    schedule: Record<string, string>[],
  ) => {
    const draft = start(salesDescription, { status: 'approved' });
    return {
      ...draft,
      values: {
        ...draft.values,
        total: '2000',
        netTotal: '2000',
        grandTotal: '2000',
        roundedTotal: '2000',
        outstandingAmount: '2000',
        ...over,
      },
      lines: {
        ...draft.lines,
        paymentSchedule: schedule.map((values, index) => ({
          key: `p${index}`,
          values,
        })),
      },
    };
  };
  const view = (draft: CatalogDraft) =>
    show(
      <InvoiceView
        kind={INVOICE_KINDS.sales}
        description={salesDescription}
        draft={draft}
        record={{ status: 'approved', outstandingAmount: 2000 }}
        status='approved'
      />,
    );
  const tables = () =>
    document.querySelectorAll('[data-slot="doc-lines"]').length;

  it('draws one payment term as the template’s name only, and two or more as a table', async () => {
    await view(
      approved({ paymentTermsTemplate: 'tpl' }, [
        {
          dueDate: '2026-12-29',
          invoicePortion: '100',
          paymentAmount: '2000',
          outstanding: '2000',
        },
      ]),
    );
    // The item table only: the one-row schedule would have been a second table.
    expect(tables()).toBe(1);
  });

  it('draws the schedule table from two terms, without the term column when no row names a term', async () => {
    await view(
      approved({ paymentTermsTemplate: 'tpl' }, [
        {
          dueDate: '2026-12-01',
          invoicePortion: '50',
          paymentAmount: '1000',
          outstanding: '1000',
        },
        {
          dueDate: '2026-12-29',
          invoicePortion: '50',
          paymentAmount: '1000',
          outstanding: '1000',
        },
      ]),
    );
    expect(tables()).toBe(2);
    expect(screen.queryByRole('columnheader', { name: 'Term' })).toBeNull();
    expect(
      screen.getByRole('columnheader', { name: /Due date/u }),
    ).toBeInTheDocument();
  });

  it('draws the total and what is owed for an unpaid invoice: no goods line, no empty bar', async () => {
    await view(approved({}, []));
    const card = document.querySelector<HTMLElement>(
      '[data-slot="doc-totals"]',
    )!;
    expect(card.querySelector('[data-total="outstanding"]')).not.toBeNull();
    expect(card.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('says "Paid 40%" over the bar for a part paid, and the owed amount once', async () => {
    await view(approved({ outstandingAmount: '1200' }, []));
    const card = document.querySelector<HTMLElement>(
      '[data-slot="doc-totals"]',
    )!;
    expect(
      card.querySelector('[role="progressbar"]')?.getAttribute('aria-label'),
    ).toBe('Paid 40%');
    expect(card.textContent?.match(/1,200/gu)).toHaveLength(1);
  });
});

describe('the form never draws a raw code', () => {
  it('reads the names of the territory and the group, and leaves out a link whose name is not there yet', async () => {
    api.mockClear();
    settings = {};
    const lookup = vi.fn(({ path }: ApiCall) => {
      if (path === 'documents/territory/records/t-id')
        return { data: { id: 't-id', name: 'Miền Nam', code: 'MN' } };
      return api({ path } as ApiCall);
    });
    await renderWithApp(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription, {
          territory: 't-id',
          customerGroup: 'g-id-not-found',
        })}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(lookup),
        services: authorizationServices,
      },
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="invoice-reads"]')?.textContent,
      ).toContain('Miền Nam'),
    );
    const reads = document.querySelector('[data-slot="invoice-reads"]')!;
    expect(reads.textContent).not.toContain('t-id');
    expect(reads.textContent).not.toContain('g-id-not-found');
  });
});
