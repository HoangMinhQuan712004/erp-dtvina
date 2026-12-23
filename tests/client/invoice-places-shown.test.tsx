// No field of `invoices/places.ts` goes missing on the new frame (wave 2c, "trường biến mất"): every head field a person can
// type (surface `f`) is a `data-doc-field` of the form, and the order of the property-column groups is the mockup's.
import {
  renderWithApp,
  answerApi,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { InvoiceForm } from '../../client/pages/accounting/invoices/form.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import {
  PURCHASE_PLACES,
  SALES_PLACES,
  type Cell,
} from '../../client/pages/accounting/invoices/places.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import sales from './fixtures/sales-invoice-description.json' with { type: 'json' };
import purchase from './fixtures/purchase-invoice-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const descriptions = {
  sales: sales as unknown as DocumentTypeDescription,
  purchase: purchase as unknown as DocumentTypeDescription,
};

// "Trả tiền luôn" is drawn only for someone who may pay suppliers.
vi.mock('../../client/hooks/use-money-side.js', () => ({
  useMoneySide: () => true,
}));

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'accounting/settings')
    return { data: { roundingMethod: 'bankers' } };
  if (path === 'accounting/company')
    return { data: { defaultReceivableAccount: 'a131' } };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

function Harness({
  kind,
  initial,
}: {
  readonly kind: 'sales' | 'purchase';
  readonly initial: CatalogDraft;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <InvoiceForm
      kind={INVOICE_KINDS[kind]}
      description={descriptions[kind]}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      save={{
        primary: { label: 'Lưu nháp', onSelect: () => undefined },
        edited: 0,
      }}
    />
  );
}

const start = (kind: 'sales' | 'purchase'): CatalogDraft => {
  const description = descriptions[kind];
  const base = draftOf(description, undefined, {
    postingDate: '2026-11-29',
    customer: 'c1',
    supplier: 's1',
    debitTo: 'a131',
    creditTo: 'a331',
  });
  return {
    ...base,
    lines: {
      ...base.lines,
      items: [
        {
          key: 'r1',
          values: {
            itemCode: 'i1',
            itemName: 'Laptop',
            qty: '2',
            uom: 'Cái',
            rate: '1000',
            conversionFactor: '1',
            amount: '2000',
          },
        },
      ],
    },
  };
};

/**
 * The cells that are typed and shown whatever the state of the document: not the tables (`items`, `taxes`, schedules, which have
 * their own sections), not what only shows under a switch or a return (`depends_on` in ERPNext), not what the system writes.
 */
const CONDITIONAL = new Set([
  'items',
  'taxes',
  'returnAgainst',
  'updateOutstandingForSelf',
  'isDebitNote',
  'isReturn',
  'postingTime',
  'conversionRate',
  'paidAmount',
  'modeOfPayment',
  'cashBankAccount',
  'clearanceDate',
  'writeOffAccount',
  'writeOffCostCenter',
  'releaseDate',
  'holdComment',
  'additionalDiscountAccount',
  'applyDiscountOn',
  'isCashOrNonTradeDiscount',
  'onlyIncludeAllocatedPayments',
  'ignoreDefaultPaymentTermsTemplate',
  // The unlock of the posting time is the date cell's own padlock, not a cell.
  'setPostingTime',
  // The day of the customer's order shows once its number is typed.
  'poDate',
  // The one group that closes ("Ít dùng") keeps its fields out of the DOM until it is opened; the test below opens it.
  'sellingPriceList',
  'disableRoundedTotal',
  'allocateAdvancesAutomatically',
  'againstIncomeAccount',
  'useCompanyRoundoffCostCenter',
  'isOpening',
  'letterHead',
  'tcName',
  'terms',
  'paymentSchedule',
  'advances',
  'otherChargesCalculation',
  'itemWiseTaxDetails',
]);

const typed = (
  kind: 'sales' | 'purchase',
  places: Readonly<Record<string, readonly Cell[] | undefined>>,
) => {
  const real = new Set(descriptions[kind].fields.map((field) => field.name));
  return Object.entries(places)
    .filter(
      ([group]) => group !== 'lines' && group !== 'taxes' && group !== 'status',
    )
    .flatMap(([, cells]) => cells ?? [])
    .filter(
      ([name, surface]) =>
        surface === 'f' && !CONDITIONAL.has(name) && real.has(name),
    )
    .map(([name]) => name);
};

it('a new sale shows no empty table but its items, and "Seldom used" opens onto its fields', async () => {
  await renderWithApp(<Harness kind='sales' initial={start('sales')} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });
  expect(document.querySelectorAll('[data-slot=doc-lines]')).toHaveLength(1);
  expect(document.querySelector('[data-slot=invoice-payments]')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /Seldom used/u }));
  for (const name of ['sellingPriceList', 'disableRoundedTotal'])
    expect(document.querySelector(`[data-doc-field="${name}"]`)).not.toBeNull();
  // A tax row is added from the money group, and its table then stands under the items.
  await userEvent.click(screen.getByRole('button', { name: /Add tax/u }));
  expect(document.querySelectorAll('[data-slot=doc-lines]')).toHaveLength(2);
});

describe.each([
  ['sales', SALES_PLACES],
  ['purchase', PURCHASE_PLACES],
] as const)(
  'the %s invoice form keeps every typed head field',
  (kind, places) => {
    it('draws each of them as a doc field (none was lost with the folds)', async () => {
      await renderWithApp(<Harness kind={kind} initial={start(kind)} />, {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: authorizationServices,
      });
      const drawn = new Set(
        [...document.querySelectorAll('[data-doc-field]')].map((node) =>
          node.getAttribute('data-doc-field'),
        ),
      );
      const missing = typed(kind, places).filter((name) => !drawn.has(name));
      expect(missing).toEqual([]);
    });

    it('keeps the property-column groups in the mockup order', async () => {
      await renderWithApp(<Harness kind={kind} initial={start(kind)} />, {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
        services: authorizationServices,
      });
      const titles = [
        ...document.querySelectorAll('[data-slot=property-group]'),
      ].map(
        (group) =>
          group
            .querySelector('h3, [data-slot=collapsible-trigger], button')
            ?.textContent?.trim() ?? '',
      );
      // After "Tiền" (the totals slot, which the page puts first). A purchase keeps what is rarely typed as rows of "Other"; a sale
      // (owner 2026-12-22) has the rows a seller fills in "Other" and the rest in "Seldom used", the one group that closes.
      const order =
        kind === 'purchase'
          ? ['Accounting', 'Other']
          : ['Payment', 'Other', 'Seldom used'];
      const at = order.map((word) =>
        titles.findIndex((title) =>
          title.toLowerCase().includes(word.toLowerCase()),
        ),
      );
      const found = at.filter((index) => index >= 0);
      expect(found).toHaveLength(order.length);
      expect([...found].sort((a, b) => a - b)).toEqual(found);
    });
  },
);
