// Rule 37: the kind of an invoice draft is a select of the band's row (ERPNext's is_return / is_debit_note), not a strip of radios.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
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

let settings: Record<string, unknown> = {};
const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers', ...settings } };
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
      <output data-testid='state'>
        {String(draft.lines.items?.length)}|{draft.values.isReturn}|
        {draft.values.isDebitNote}
      </output>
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

describe('the invoice kind in the band row', () => {
  it('is a select with the three sales kinds; choosing Return sets the flags and keeps the lines', async () => {
    api.mockClear();
    settings = {};
    const initial = start(salesDescription);
    await show(
      <Harness kind='sales' description={salesDescription} initial={initial} />,
    );
    expect(document.querySelector('[data-slot=doc-kind-picker]')).toBeNull();
    // Seldom changed by hand (a return starts from its invoice), so it waits in "Seldom used" (owner 2026-12-22).
    await userEvent.click(screen.getByRole('button', { name: /Seldom used/u }));
    const row = document.querySelector('[data-doc-field=isReturn]')!;
    await userEvent.click(row.querySelector('button')!);
    const select = await waitFor(() => {
      const found = row.querySelector<HTMLElement>('#t-kind');
      expect(found).not.toBeNull();
      return found!;
    });
    await userEvent.click(select);
    expect(await screen.findAllByRole('option')).toHaveLength(3);
    await userEvent.click(screen.getByRole('option', { name: /Return/u }));
    await waitFor(() =>
      expect(row.querySelector('#t-kind')).toHaveTextContent(/Return/u),
    );
    // The lines are not touched by the change.
    // One line kept, the return flag set, the debit-note flag cleared.
    expect(screen.getByTestId('state').textContent?.replace(/\s/gu, '')).toBe(
      '1|true|false',
    );
  });

  it('a purchase asks for no kind at its head; "Return" is a row of the side column', async () => {
    api.mockClear();
    settings = {};
    await show(
      <Harness
        kind='purchase'
        description={purchaseDescription}
        initial={start(purchaseDescription)}
      />,
    );
    expect(document.querySelector('#t-kind')).toBeNull();
    expect(
      document.querySelector(
        '[data-slot=optional-field][data-doc-field=isReturn]',
      ),
    ).not.toBeNull();
  });

  it('a return made from an original shows the kind locked, not a select', async () => {
    api.mockClear();
    settings = {};
    await show(
      <Harness
        kind='sales'
        description={salesDescription}
        initial={start(salesDescription, {
          isReturn: 'true',
          returnAgainst: 'x1',
        })}
      />,
    );
    const locked = document.querySelector('[data-slot=kind-locked]');
    expect(locked).toHaveTextContent(/Return/u);
    expect(locked?.getAttribute('role')).not.toBe('combobox');
  });
});
