// Đơn mua and Nhà cung cấp of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o): every field of a
// line is a column, Enter walks the lines, the tax of the whole order shows in the totals, and a tax code another supplier
// has is said under the box.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
  type AuthorizationSnapshot,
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
import type { CatalogConfig } from '../../client/pages/catalogs/config.js';
import {
  createBody,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { SupplierShortForm } from '../../client/pages/catalogs/supplier-short.js';
import { OrderFields } from '../../client/pages/purchasing/order/fields.js';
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
  field('supplier', 'catalog', { catalog: 'supplier' }),
  field('transactionDate', 'date'),
  field('scheduleDate', 'date'),
  field('setWarehouse', 'catalog', { catalog: 'warehouse' }),
  field('currency'),
  field('conversionRate', 'decimal'),
  field('taxesAndCharges', 'catalog', {
    catalog: 'purchaseTaxesAndChargesTemplate',
  }),
  field('remarks', 'text'),
];
const lineFields = [
  field('itemCode', 'catalog', { catalog: 'item' }),
  field('qty', 'decimal'),
  field('uom', 'catalog', { catalog: 'uom' }),
  field('rate', 'decimal'),
  field('priceListRate', 'decimal'),
  field('discountPercentage', 'decimal'),
  field('itemTaxTemplate', 'catalog', { catalog: 'itemTaxTemplate' }),
  field('scheduleDate', 'date'),
  field('warehouse', 'catalog', { catalog: 'warehouse' }),
  field('description', 'text'),
];
const supplierFields = [
  field('code'),
  field('name', 'string', { required: true }),
  field('taxId'),
];

const description = (
  key: string,
  fields: readonly ReturnType<typeof field>[],
  lines: readonly ReturnType<typeof field>[] = [],
): DocumentTypeDescription =>
  ({
    key,
    kind: 'document',
    title: 'purchasingScreens.lines',
    subsystem: 'purchasing',
    statuses: ['draft', 'approved'],
    fields,
    lines: lines.length
      ? [{ key: 'items', title: 'purchasingScreens.lines', fields: lines }]
      : [],
  }) as unknown as DocumentTypeDescription;

const OFF: readonly FeatureKey[] = [
  'fullEntry',
  'accounting',
  'foreignCurrency',
];

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        roles: [],
        pages: [],
        resources: [],
      } as unknown as AuthorizationSnapshot,
    };
  if (method === 'GET' && path === 'purchasing/orderTaxRows')
    return {
      data: {
        taxes: [
          {
            chargeType: 'onNetTotal',
            rate: 10,
            category: 'total',
            addDeductTax: 'add',
            accountHead: '',
          },
        ],
        itemTaxTemplates: {},
      },
    };
  if (method === 'GET' && path === 'purchasing/supplierTaxMatches')
    return { data: [{ id: 's9', name: 'Hoà Phát' }] };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    [...headFields, ...lineFields, ...supplierFields].map((item) => [
      item.name,
      item.name,
    ]),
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

function Order({
  lines,
}: {
  readonly lines: readonly Record<string, string>[];
}): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: {
      supplier: 's1',
      transactionDate: '2026-12-22',
      scheduleDate: '2026-12-30',
      setWarehouse: 'w1',
      currency: 'VND',
      conversionRate: '1',
      taxesAndCharges: 't1',
    },
    lines: {
      items: lines.map((values, at) => ({ key: `k${at}`, values })),
    },
  });
  useEffect(() => {
    drafts.current = draft;
  });
  return (
    <OrderFields
      description={description('purchaseOrder', headFields, lineFields)}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      status='draft'
    />
  );
}

const box = (id: string): HTMLInputElement =>
  document.querySelector<HTMLInputElement>(`#${id}`)!;

describe('the short purchase order', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('has every field of a line as a column and the order tax in the totals', async () => {
    await show(
      <Order
        lines={[{ itemCode: 'i', qty: '5', rate: '20000', warehouse: 'w2' }]}
      />,
    );
    const headers = () =>
      screen
        .getAllByRole('columnheader')
        .map((node) => node.textContent ?? '')
        .join('|');
    await screen.findAllByText('Own warehouse');
    expect(headers()).toContain('Own warehouse');
    expect(screen.getByText('Receiving warehouse for all')).toBeTruthy();
    // 5 × 20,000 and the order's 10%.
    await waitFor(() => expect(document.body.textContent).toContain('110,000'));
  });

  it('marks its table for the wide drawer, keeps no room for an arrow and puts the other way of adding last', async () => {
    await show(
      <Order
        lines={[{ itemCode: 'i', qty: '5', rate: '20000', warehouse: 'w2' }]}
      />,
    );
    await screen.findAllByText('Own warehouse');
    expect(
      document.querySelector('[data-slot=doc-lines-shell][data-line-columns]'),
    ).toBeTruthy();
    const name = document.querySelector('[data-doc-row] [data-doc-first]')!;
    expect(name.firstElementChild!.childElementCount).toBe(1);
  });

  it('sends a discounted line as the price before it, and every column of the line', async () => {
    const user = userEvent.setup();
    await show(
      <Order
        lines={[
          {
            itemCode: 'i',
            qty: '2',
            rate: '100000',
            scheduleDate: '2027-01-05',
            warehouse: 'w2',
            description: 'sơn đỏ',
          },
        ]}
      />,
    );
    await waitFor(() =>
      expect(box('t-items-0-discountPercentage')).toBeTruthy(),
    );
    await user.type(box('t-items-0-discountPercentage'), '10');
    await waitFor(() =>
      expect(
        createBody(
          description('purchaseOrder', headFields, lineFields),
          drafts.current!,
        ).lines?.items?.[0]?.values,
      ).toMatchObject({
        priceListRate: 100000,
        discountPercentage: 10,
        scheduleDate: '2027-01-05',
        warehouse: 'w2',
        description: 'sơn đỏ',
      }),
    );
    // 2 × 90,000 and the order's 10%.
    await waitFor(() => expect(document.body.textContent).toContain('198,000'));
  });

  it('walks quantity, price and the next line with Enter, and adds none after an empty one', async () => {
    const user = userEvent.setup();
    await show(<Order lines={[{ itemCode: 'i', qty: '5' }]} />);
    await waitFor(() => expect(box('t-items-0-qty')).toBeTruthy());
    box('t-items-0-qty').focus();
    await user.keyboard('{Enter}');
    expect(document.activeElement?.id).toBe('t-items-0-rate');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(drafts.current!.lines.items).toHaveLength(2));
    await waitFor(() =>
      expect(document.activeElement?.id).toBe('t-items-1-item'),
    );
    box('t-items-1-rate').focus();
    await user.keyboard('{Enter}');
    expect(drafts.current!.lines.items).toHaveLength(2);
  });
});

function Supplier(): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: { name: 'Thép Bắc', taxId: '' },
    lines: {},
  });
  return (
    <SupplierShortForm
      place={{
        module: 'purchasing',
        key: 'supplier',
        name: 'supplier',
        path: '',
      }}
      config={
        {
          key: 'supplier',
          form: [{ rows: ['code', 'name', 'taxId'] }],
        } as unknown as CatalogConfig
      }
      description={description('supplier', supplierFields)}
      draft={draft}
      onChange={setDraft}
      mode='create'
      idPrefix='s'
    />
  );
}

describe('the short supplier form', () => {
  it('says which supplier already has the tax code', async () => {
    const user = userEvent.setup();
    await show(<Supplier />);
    await user.type(box('s-taxId'), '0312345678');
    await screen.findByText('Already there: Hoà Phát', {}, { timeout: 3000 });
  });
});
