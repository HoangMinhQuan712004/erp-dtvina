// Choosing a line, moving the panel to another line and closing it draw almost nothing: the form around the lines is not drawn
// again, the other lines are not drawn again, and the lines' own details are not worked out for every line on every step
// (.agents/rules/performance.md, "Browser" item 11; 20 lines, CPU x4: 288 ms to open, 288 ms to move before this).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { waitFor } from '@testing-library/react';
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

// `formDraws` counts the draws of the invoice form itself (it asks `useLinkTitles` once per draw), `plans` the times a line's
// details were worked out, `qty` the draws of a line's quantity cell.
const draws = vi.hoisted(() => ({ formDraws: 0, plans: 0, qty: 0 }));
vi.mock('../../client/pages/accounting/line-title.js', async (original) => {
  const real =
    await original<
      typeof import('../../client/pages/accounting/line-title.js')
    >();
  return {
    ...real,
    useLinkTitles: (...args: Parameters<typeof real.useLinkTitles>) => {
      draws.formDraws += 1;
      return real.useLinkTitles(...args);
    },
  };
});
vi.mock(
  '../../client/components/document-form/doc-line-details.js',
  async (original) => {
    const real =
      await original<
        typeof import('../../client/components/document-form/doc-line-details.js')
      >();
    return {
      ...real,
      planDetails: (...args: Parameters<typeof real.planDetails>) => {
        draws.plans += 1;
        return real.planDetails(...args);
      },
    };
  },
);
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
}: {
  readonly initial: CatalogDraft;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <InvoiceForm
      kind={INVOICE_KINDS.sales}
      description={description}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      save={{
        primary: { label: 'Save invoice', onSelect: () => undefined },
        edited: 0,
      }}
    />
  );
}

const LINES = 20;
const start = (): CatalogDraft => {
  const base = draftOf(description, undefined, {
    postingDate: '2026-11-29',
    customer: 'c1',
    debitTo: 'a131',
  });
  return {
    ...base,
    lines: {
      ...base.lines,
      items: Array.from({ length: LINES }, (_, at) => ({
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

const table = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-slot="doc-lines"]')!;
const handle = (at: number): HTMLElement =>
  table().querySelectorAll<HTMLElement>('[data-doc-select]')[at]!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
const reset = () => {
  draws.formDraws = 0;
  draws.plans = 0;
  draws.qty = 0;
};

beforeEach(reset);

describe('choosing and moving between the lines of an invoice', () => {
  it('opening a line, moving to the next and closing do not draw the form or the other lines', async () => {
    await renderWithApp(<Harness initial={start()} />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
      // The panel stands in a sheet here (no frame): the draws are the same.
    });
    await waitFor(() => expect(draws.qty).toBeGreaterThanOrEqual(LINES));
    await settle();
    const user = userEvent.setup();

    // Opening a line.
    reset();
    await user.click(handle(5));
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="doc-line-details"]'),
      ).toBeInTheDocument(),
    );
    await settle();
    const opened = { ...draws };
    // Moving to the next line (the panel's button).
    reset();
    await user.click(
      document.querySelector<HTMLElement>(
        '[data-slot="doc-line-details"] button[aria-label="Next row"]',
      )!,
    );
    await settle();
    const moved = { ...draws };
    // Closing.
    reset();
    await user.click(
      document.querySelector<HTMLElement>(
        '[data-slot="doc-line-details"] button[aria-label="Close"]',
      )!,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="doc-line-details"]'),
      ).not.toBeInTheDocument(),
    );
    await settle();
    const closed = { ...draws };

    // The form around the lines does not draw for a choice of line.
    expect(opened.formDraws).toBe(0);
    expect(moved.formDraws).toBe(0);
    expect(closed.formDraws).toBe(0);
    // Only the line that was framed and the one that is, are drawn: two quantity cells at most.
    expect(opened.qty).toBeLessThanOrEqual(2);
    expect(moved.qty).toBeLessThanOrEqual(2);
    expect(closed.qty).toBeLessThanOrEqual(2);
    // The details are worked out for the lines drawn and the framed one (a few), never for all 20 lines at each step.
    expect(opened.plans).toBeLessThanOrEqual(6);
    expect(moved.plans).toBeLessThanOrEqual(6);
    expect(closed.plans).toBeLessThanOrEqual(6);
  });
});
