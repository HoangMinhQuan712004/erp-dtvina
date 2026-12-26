// Đơn bán of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o): the delivery day starts empty, the
// stock of each line in its own warehouse, a line's own day and warehouse, the debt over the limit, quotations taken into
// the order, a saved draft read again, a person without prices, and the price shown as soon as the item is chosen.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { FeaturesContext, type FeatureKey } from '../../client/lib/features.js';
import enUS from '../../client/locales/en-US.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import type { CreditStatus } from '../../client/pages/sales/selling/credit-status.js';
import { SellingFields } from '../../client/pages/sales/selling/fields.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (
  name: string,
  type = 'string',
  extra: Record<string, unknown> = {},
) => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: false,
  filterable: false,
  searchable: false,
  ...extra,
});

const headFields = [
  field('customer', 'catalog', { catalog: 'customer' }),
  field('poNo'),
  field('transactionDate', 'date'),
  field('deliveryDate', 'date'),
  field('validTill', 'date'),
  field('setWarehouse', 'catalog', { catalog: 'warehouse' }),
  field('currency'),
  field('conversionRate', 'decimal'),
  field('taxesAndCharges', 'catalog', {
    catalog: 'salesTaxesAndChargesTemplate',
  }),
  field('shippingAddress', 'text'),
  field('remarks', 'text'),
  field('advancePaid', 'decimal'),
];
const priced = ['rate', 'priceListRate', 'discountPercentage', 'amount'];
const lineFields = [
  field('itemCode', 'catalog', { catalog: 'item' }),
  field('qty', 'decimal'),
  field('uom', 'catalog', { catalog: 'uom' }),
  field('rate', 'decimal'),
  field('priceListRate', 'decimal'),
  field('discountPercentage', 'decimal'),
  field('itemTaxTemplate', 'catalog', { catalog: 'itemTaxTemplate' }),
  field('deliveryDate', 'date'),
  field('warehouse', 'catalog', { catalog: 'warehouse' }),
  field('description', 'text'),
  field('quotation'),
  field('quotationItem'),
];

const description = (withPrices = true): DocumentTypeDescription =>
  ({
    key: 'salesOrder',
    kind: 'document',
    title: 'testColumns.customer',
    subsystem: 'sales',
    statuses: ['draft', 'approved'],
    fields: headFields,
    lines: [
      {
        key: 'items',
        title: 'testColumns.customer',
        fields: withPrices
          ? lineFields
          : lineFields.filter((one) => !priced.includes(one.name)),
      },
    ],
  }) as unknown as DocumentTypeDescription;

const OFF: readonly FeatureKey[] = [
  'fullEntry',
  'accounting',
  'foreignCurrency',
];

const api = vi.fn(({ method, path, query }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: false, permissions: [] } };
  if (method === 'GET' && path === 'documents')
    return { data: [{ key: 'quotation', actions: ['view'] }] };
  if (method === 'GET' && path === 'sales/availability') {
    // Item "i": 4 in the common warehouse, 20 in the other; "s" keeps no stock.
    const place = String(query?.warehouse ?? '');
    return { data: { i: place === 'w2' ? 20 : 4 } };
  }
  if (method === 'GET' && path === 'sales/linePrices')
    return { data: { 'i:': 350 } };
  if (method === 'GET' && path === 'sales/taxRows')
    return { data: { taxes: [], itemTaxTemplates: {}, addFromItems: true } };
  if (method === 'GET' && path === 'sales/taxTemplate')
    return { data: { taxesAndCharges: null } };
  if (method === 'GET' && path === 'documents/quotation/records')
    return {
      data: {
        items: [
          {
            id: 'q1',
            number: 'BG-2026-00003',
            transactionDate: '2026-12-18',
            validTill: '2027-01-17',
            grandTotal: 103125000,
          },
        ],
      },
    };
  if (method === 'POST' && path === 'documents/salesOrder/draft')
    return {
      data: {
        values: { customer: 'c1' },
        lines: {
          items: [
            {
              values: { itemCode: 'i', qty: 2, uom: 'u', rate: 90 },
              source: { id: 'q1', lineId: 'ql1' },
            },
          ],
        },
      },
    };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    [...headFields, ...lineFields].map((item) => [item.name, item.name]),
  ),
};

const show = (element: ReactElement) =>
  renderWithApp(
    <FeaturesContext.Provider
      value={{
        status: 'ready',
        answer: { disabled: OFF },
        reload: () => Promise.resolve(),
      }}
    >
      <AuthenticationProvider>
        <Routes>
          <Route path='/new' element={element} />
        </Routes>
      </AuthenticationProvider>
    </FeaturesContext.Provider>,
    {
      route: '/new',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        });
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );

const drafts: { current?: CatalogDraft } = {};
const saved = vi.fn();

function Order({
  lines,
  values = {},
  withPrices = true,
  credit,
  kind = 'order',
}: {
  readonly kind?: 'order' | 'quotation';
  readonly lines: readonly Record<string, string>[];
  readonly values?: Record<string, string>;
  readonly withPrices?: boolean;
  readonly credit?: CreditStatus;
}): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: {
      customer: 'c1',
      transactionDate: '2026-12-22',
      deliveryDate: '',
      setWarehouse: 'w1',
      currency: 'VND',
      conversionRate: '1',
      ...values,
    },
    lines: {
      items: lines.map((line, at) => ({ key: `k${at}`, values: line })),
    },
  });
  useEffect(() => {
    drafts.current = draft;
  });
  return (
    <SellingFields
      kind={kind}
      description={description(withPrices)}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      status='draft'
      companyCurrency='VND'
      roundingMethod='commercial'
      credit={credit}
      bar={{
        edited: 1,
        onSave: saved,
        onDiscard: () => undefined,
        busy: false,
      }}
    />
  );
}

const box = (id: string): HTMLInputElement =>
  document.querySelector<HTMLInputElement>(`#${id}`)!;
const text = (): string => document.body.textContent ?? '';

describe('the short sales order', () => {
  beforeEach(() => {
    api.mockClear();
    saved.mockClear();
  });

  it('starts with no delivery day and asks for it at its box before saving', async () => {
    const user = userEvent.setup();
    await show(<Order lines={[{ itemCode: 'i', qty: '1' }]} />);
    await screen.findAllByText('Delivery warehouse');
    await user.click(screen.getByRole('button', { name: /Save draft/u }));
    expect(saved).not.toHaveBeenCalled();
    expect(text()).toContain('Choose the delivery day');
    expect(text()).toContain('1 cell changed, not saved');
  });

  it('adds up two lines of an item from one warehouse, and reads a line’s own warehouse', async () => {
    await show(
      <Order
        lines={[
          { itemCode: 'i', qty: '3', uom: 'u' },
          { itemCode: 'i', qty: '3', uom: 'u' },
          { itemCode: 'i', qty: '25', uom: 'u', warehouse: 'w2' },
          { itemCode: 's', qty: '9', uom: 'u' },
        ]}
      />,
    );
    // 4 in the common warehouse: the first line is covered, the second takes 2 too many. 20 in the other: 5 short.
    await waitFor(() => expect(text()).toContain('2 short'));
    await waitFor(() => expect(text()).toContain('5 short'));
    // The two lines, and how many lines lack goods beside the title.
    expect(text()).toContain('4 items, 2 short');
    expect(text().match(/short/gu)).toHaveLength(3);
  });

  it('lets the lines that follow the head go on following it', async () => {
    await show(
      <Order
        // A second line with a warehouse of its own keeps the column on screen.
        lines={[
          { itemCode: 'i', qty: '1', warehouse: 'w1' },
          { itemCode: 'i', qty: '1', warehouse: 'w2' },
        ]}
        values={{ deliveryDate: '2027-01-05' }}
      />,
    );
    await screen.findAllByText('Own warehouse');
    // The line's warehouse is the head's: the box stays empty, saying it follows.
    expect(text()).toContain(enUS.shortForms.order.followWarehouse);
  });

  it('shows the price of the list as soon as the line has its item, with the price left to the server', async () => {
    await show(<Order lines={[{ itemCode: 'i', qty: '2' }]} />);
    await waitFor(() => expect(box('t-items-0-rate').value).toBe('350'));
    expect(drafts.current!.lines.items![0]!.values).toMatchObject({
      priceListRate: '350',
      rate: '',
    });
    expect(text()).toContain('700');
  });

  it('shows the same list price on a quotation', async () => {
    await show(
      <Order kind='quotation' lines={[{ itemCode: 'i', qty: '2' }]} />,
    );
    await waitFor(() => expect(box('t-items-0-rate').value).toBe('350'));
    expect(drafts.current!.lines.items![0]!.values).toMatchObject({
      priceListRate: '350',
      rate: '',
    });
  });

  it('shows the debt against the limit and, over it, the box above the lines', async () => {
    await show(
      <Order
        lines={[{ itemCode: 'i', qty: '2', rate: '1000' }]}
        values={{ advancePaid: '500' }}
        credit={{ limit: 1500, outstanding: 0, controller: false }}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot=credit-box][data-over=true]'),
      ).toBeTruthy(),
    );
    expect(document.querySelector('[data-slot=credit-usage]')).toBeTruthy();
    expect(text()).toContain('Received in advance');
  });

  it('keeps a saved draft’s day and figures', async () => {
    await show(
      <Order
        lines={[{ itemCode: 'i', qty: '2', rate: '100', priceListRate: '100' }]}
        values={{ deliveryDate: '2027-01-05' }}
      />,
    );
    await waitFor(() => expect(box('t-items-0-rate').value).toBe('100'));
    expect(text()).not.toContain('Choose the delivery day');
  });

  it('shows no money to a person without the price columns', async () => {
    await show(
      <Order
        lines={[{ itemCode: 'i', qty: '2', warehouse: 'w2' }]}
        withPrices={false}
      />,
    );
    await screen.findAllByText('Own warehouse');
    expect(document.querySelector('[data-slot=quotation-totals]')).toBeNull();
    expect(box('t-items-0-rate')).toBeNull();
    expect(api.mock.calls.map(([call]) => call.path)).not.toContain(
      'sales/linePrices',
    );
  });

  it('takes quotations from a table and keeps their price', async () => {
    const user = userEvent.setup();
    await show(<Order lines={[{}]} />);
    await user.click(
      await screen.findByRole('button', { name: /Take from quotations/u }),
    );
    // jsdom shows both the table and the phone cards; either box ticks the quotation.
    const boxes = await screen.findAllByRole('checkbox', {
      name: 'BG-2026-00003',
    });
    await user.click(boxes[0]!);
    await user.click(screen.getByRole('button', { name: /Take 1 quotation/u }));
    await waitFor(() =>
      expect(drafts.current!.lines.items![0]!.values).toMatchObject({
        quotationItem: 'ql1',
        rate: '90',
      }),
    );
  });
});
