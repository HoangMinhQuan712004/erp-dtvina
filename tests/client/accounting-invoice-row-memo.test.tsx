// The invoice's item table draws only the lines that changed: adding a line to a long invoice no longer redraws the old ones,
// and a line that was not redrawn still writes onto the newest draft (docs/design/perf-client.md, section 11).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
import { authorizationServices } from './authorization-services.js';

// Each call of `cellUnit` for an item's quantity is one draw of that line's quantity cell.
const draws = vi.hoisted(() => ({ qty: 0 }));
vi.mock(
  '../../client/pages/accounting/invoices/row-rules.js',
  async (original) => {
    const real =
      await original<
        typeof import('../../client/pages/accounting/invoices/row-rules.js')
      >();
    return {
      ...real,
      cellUnit: (...args: Parameters<typeof real.cellUnit>) => {
        if (args[0] === 'items' && args[1] === 'qty') draws.qty += 1;
        return real.cellUnit(...args);
      },
    };
  },
);

const description = sales as unknown as DocumentTypeDescription;
const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers' } };
  if (path === 'accounting/company')
    return { data: { defaultReceivableAccount: 'a131' } };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

function Harness({
  initial,
  onDraft,
}: {
  readonly initial: CatalogDraft;
  readonly onDraft: (draft: CatalogDraft) => void;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <InvoiceForm
      kind={INVOICE_KINDS.sales}
      description={description}
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft(next);
      }}
      problems={{}}
      idPrefix='t'
      save={{
        primary: { label: 'Save invoice', onSelect: () => undefined },
        edited: 0,
      }}
    />
  );
}

const start = (count: number): CatalogDraft => {
  const base = draftOf(description, undefined, {
    postingDate: '2026-11-29',
    customer: 'c1',
    debitTo: 'a131',
  });
  return {
    ...base,
    lines: {
      ...base.lines,
      items: Array.from({ length: count }, (_, at) => ({
        key: `r${at}`,
        values: {
          itemCode: `i${at}`,
          itemName: `Item ${at}`,
          qty: '2',
          uom: 'Cái',
          rate: '1000',
          conversionFactor: '1',
          amount: '2000',
        },
      })),
    },
  };
};

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

const itemTable = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-slot="doc-lines"]')!;

beforeEach(() => {
  draws.qty = 0;
});

describe('the item lines of an invoice', () => {
  it('adding a line draws the new one and the one that was last, not the other ones', async () => {
    let last: CatalogDraft | undefined;
    await show(
      <Harness initial={start(12)} onDraft={(next) => (last = next)} />,
    );
    await waitFor(() => expect(draws.qty).toBeGreaterThanOrEqual(12));
    // Let the page settle (what loads after the first draw may draw the lines once more).
    await new Promise((resolve) => setTimeout(resolve, 300));
    const add = itemTable().querySelector<HTMLElement>(
      '[data-slot="doc-line-add"] button',
    )!;
    const user = userEvent.setup();
    // The first change works every line's figures out (the lines of a saved invoice already hold them): once that has
    // happened, a later change leaves the lines it did not touch as they were.
    await user.click(add);
    await waitFor(() => expect(last?.lines.items).toHaveLength(13));
    await new Promise((resolve) => setTimeout(resolve, 300));
    draws.qty = 0;
    await user.click(add);
    await waitFor(() => expect(last?.lines.items).toHaveLength(14));
    await waitFor(() =>
      expect(itemTable().querySelectorAll('[data-doc-row]')).toHaveLength(14),
    );
    expect(draws.qty).toBeLessThanOrEqual(5);
  });

  it('a change in one line and then in another keeps both', async () => {
    let last: CatalogDraft | undefined;
    await show(
      <Harness initial={start(5)} onDraft={(next) => (last = next)} />,
    );
    const user = userEvent.setup();
    const quantity = (key: string): HTMLInputElement =>
      within(
        itemTable().querySelector<HTMLElement>(`[data-doc-row="${key}"]`)!,
      ).getAllByDisplayValue('2')[0] as HTMLInputElement;
    const first = quantity('r0');
    await user.clear(first);
    await user.type(first, '7');
    await user.tab();
    await waitFor(() => expect(last?.lines.items?.[0].values.qty).toBe('7'));
    const third = quantity('r2');
    await user.clear(third);
    await user.type(third, '9');
    await user.tab();
    await waitFor(() => expect(last?.lines.items?.[2].values.qty).toBe('9'));
    expect(last?.lines.items?.[0].values.qty).toBe('7');
    expect(last?.lines.items).toHaveLength(5);
  });
});
