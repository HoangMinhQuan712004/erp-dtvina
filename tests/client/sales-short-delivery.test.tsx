// Phiếu giao of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o): written by hand and from orders,
// the stock of the lines added up, the ways out of a shortage, the lot, what a person without prices sees, the scan.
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
import { deliveryScan } from '../../client/pages/sales/selling/delivery-short-model.js';
import type { ScanMatch } from '../../client/components/scan-input.js';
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
  field('setWarehouse', 'catalog', { catalog: 'warehouse' }),
  field('postingDate', 'date'),
  field('vehicleNo'),
  field('contactPerson'),
  field('shippingAddress', 'text'),
  field('remarks', 'text'),
  field('currency'),
  field('conversionRate', 'decimal'),
  field('printWithoutAmount', 'boolean'),
];
const priced = ['rate', 'priceListRate', 'discountPercentage', 'amount'];
const lineFields = [
  field('itemCode', 'catalog', { catalog: 'item' }),
  field('qty', 'decimal'),
  field('uom', 'catalog', { catalog: 'uom' }),
  field('rate', 'decimal'),
  field('priceListRate', 'decimal'),
  field('discountPercentage', 'decimal'),
  field('amount', 'decimal'),
  field('warehouse', 'catalog', { catalog: 'warehouse' }),
  field('batchNo'),
  field('description', 'text'),
  field('soDetail'),
  field('againstSalesOrder'),
];

const description = (withPrices = true): DocumentTypeDescription =>
  ({
    key: 'deliveryNote',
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
  'serialNumbers',
];

/** What the warehouse `w1` holds of item "i"; `w2` holds `other`. */
let stock = { here: 4, other: 20, batched: false };

const api = vi.fn(({ method, path, json }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: false, permissions: [] } };
  if (method === 'GET' && path === 'documents')
    return { data: [{ key: 'salesOrder', actions: ['view'] }] };
  if (method === 'POST' && path === 'sales/deliveryContext')
    return {
      data: {
        lines: (json as { lines: { itemCode: string }[] }).lines.map(
          (line) => ({
            itemCode: line.itemCode,
            warehouse: 'w1',
            onHand: stock.here,
            otherWarehouses: stock.other
              ? [{ warehouse: 'w2', qty: stock.other }]
              : [],
            estimatedRate: 0,
            provisional: false,
            shortBy: 0,
            drafts: [],
            remaining: null,
            remainingUom: null,
            hasSerialNo: false,
            hasBatchNo: stock.batched,
            batchExpiry: null,
          }),
        ),
      },
    };
  if (path === 'sales/deliveryLots')
    return {
      data: [{ batchNo: 'LO-1', expiryDate: '2027-11-30', qty: 8 }],
    };
  if (method === 'GET' && path === 'documents/salesOrder/records')
    return {
      data: {
        items: [
          { id: 'o1', number: 'DBH-1', customer: 'c1', customerName: 'A' },
          { id: 'o2', number: 'DBH-2', customer: 'c2', customerName: 'B' },
        ],
      },
    };
  if (path === 'documents/salesOrder/records/o1')
    return {
      data: { id: 'o1', number: 'DBH-1', poNo: 'PO-9', customerName: 'A' },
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

function Note({
  lines,
  values = {},
  withPrices = true,
}: {
  readonly lines: readonly Record<string, string>[];
  readonly values?: Record<string, string>;
  readonly withPrices?: boolean;
}): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: {
      customer: 'c1',
      postingDate: '2026-12-22',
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
      kind='delivery'
      description={description(withPrices)}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      status='draft'
      companyCurrency='VND'
      roundingMethod='commercial'
      bar={{
        edited: 1,
        onSave: saved,
        onDiscard: () => undefined,
        busy: false,
      }}
    />
  );
}

const text = (): string => document.body.textContent ?? '';

describe('the short delivery note', () => {
  beforeEach(() => {
    api.mockClear();
    saved.mockClear();
    stock = { here: 4, other: 20, batched: false };
  });

  it('writes one by hand: the head boxes, no money column, the address left to the customer', async () => {
    const user = userEvent.setup();
    await show(<Note lines={[{ itemCode: 'i', qty: '2' }]} />);
    await screen.findAllByText('Issue warehouse');
    expect(document.querySelector('[data-doc-field=vehicleNo]')).toBeTruthy();
    expect(document.querySelector('[data-slot=delivery-print]')).toBeTruthy();
    expect(text()).not.toContain('discountPercentage');
    expect(text()).not.toContain('Lot');
    await user.click(screen.getByRole('button', { name: /Save draft/u }));
    expect(saved).toHaveBeenCalled();
    expect(drafts.current!.values.shippingAddress ?? '').toBe('');
  });

  it('shows no print box to a person without prices', async () => {
    await show(
      <Note lines={[{ itemCode: 'i', qty: '2' }]} withPrices={false} />,
    );
    await screen.findAllByText('Issue warehouse');
    expect(document.querySelector('[data-slot=delivery-print]')).toBeNull();
  });

  it('adds up the lines and offers the three ways out of a shortage', async () => {
    const user = userEvent.setup();
    await show(
      <Note
        lines={[
          { itemCode: 'i', qty: '3' },
          { itemCode: 'i', qty: '3' },
        ]}
      />,
    );
    // 4 held: the second line takes 2 too many, and the other warehouse holds the whole of it.
    await waitFor(() => expect(text()).toContain('2 short'));
    const panel = document.querySelector('[data-slot=shortage-panel]')!;
    expect(panel.querySelectorAll('button')).toHaveLength(3);
    await user.click(panel.querySelectorAll('button')[1]!);
    expect(
      drafts.current!.lines.items!.map((row) => [
        row.values.qty,
        row.values.warehouse ?? '',
      ]),
    ).toEqual([
      ['3', ''],
      ['1', ''],
      ['2', 'w2'],
    ]);
  });

  it('moves a whole line only to a warehouse that holds all of it', async () => {
    stock = { here: 4, other: 2, batched: false };
    await show(<Note lines={[{ itemCode: 'i', qty: '6' }]} />);
    await waitFor(() => expect(text()).toContain('2 short'));
    const panel = document.querySelector('[data-slot=shortage-panel]')!;
    // Deliver what is here, or take the missing 2 from the other one; not "all 6 from it".
    expect(panel.querySelectorAll('button')).toHaveLength(2);
  });

  it('asks for a lot only of an item kept by lot, the first to expire when left empty', async () => {
    stock = { here: 40, other: 0, batched: true };
    const user = userEvent.setup();
    await show(<Note lines={[{ itemCode: 'i', qty: '2' }]} />);
    const box = await screen.findByRole('combobox', { name: 'Lot' });
    expect(box.textContent).toContain('Take the lot that expires first');
    await user.click(box);
    await user.click(await screen.findByRole('option', { name: /LO-1/u }));
    expect(drafts.current!.lines.items![0]!.values.batchNo).toBe('LO-1');
  });

  it('keeps a saved draft as it was, with the facts of its order', async () => {
    await show(
      <Note
        lines={[
          {
            itemCode: 'i',
            itemName: 'Paint',
            qty: '2',
            batchNo: 'LO-1',
            soDetail: 'l1',
            againstSalesOrder: 'o1',
          },
        ]}
        values={{ vehicleNo: '51C-1' }}
      />,
    );
    await waitFor(() => expect(text()).toContain('PO-9'));
    // The order's line keeps its item: no picker.
    expect(text()).toContain('Paint');
    expect(drafts.current!.lines.items![0]!.values.batchNo).toBe('LO-1');
    // The order's customer is named on the card, with no picker.
    expect(
      document.querySelector('[data-doc-field=customer] :is(input, button)'),
    ).toBeNull();
  });

  it('refuses one note for two customers', async () => {
    const user = userEvent.setup();
    await show(<Note lines={[{}]} values={{ customer: '' }} />);
    await user.click(
      await screen.findByRole('button', { name: /Take from sales orders/u }),
    );
    for (const name of ['DBH-1', 'DBH-2'])
      await user.click((await screen.findAllByRole('checkbox', { name }))[0]!);
    expect(text()).toContain('Choose orders of one customer');
    expect(
      screen.getByRole('button', { name: /Take 2 orders/u }),
    ).toHaveProperty('disabled', true);
  });
});

describe('a scan on a delivery note', () => {
  const rows = [
    { key: 'a', values: { itemCode: 'i', qty: '2' } },
    { key: 'b', values: { itemCode: 'j', qty: '1', batchNo: 'LO-9' } },
  ];
  const match = (more: Partial<ScanMatch>): ScanMatch =>
    ({
      kind: 'item',
      itemCode: 'i',
      itemName: 'Paint',
      conversionFactor: 1,
      batchNo: null,
      serialNo: null,
      ...more,
    }) as ScanMatch;
  const run = (found: ScanMatch, fromOrder = true) =>
    deliveryScan(rows, found, {
      fromOrder,
      serials: false,
      words: (key) => key,
    });

  it('adds to the order’s line and never makes a line for it', () => {
    expect(run(match({}))).toMatchObject({ line: 1, qty: 3, added: false });
    expect(run(match({ itemCode: 'z' }))).toEqual({ error: 'notInOrder' });
  });

  it('names the lot of a line that has none, and refuses another lot', () => {
    const named = run(match({ kind: 'batch', batchNo: 'LO-1' }));
    expect(named).toMatchObject({ line: 1, qty: 2 });
    expect(
      run(match({ kind: 'batch', itemCode: 'j', batchNo: 'LO-2' })),
    ).toEqual({ error: 'otherLot' });
  });

  it('leaves a note written by hand to the usual rule of the scan box', () => {
    expect(run(match({ itemCode: 'z' }), false)).toBeUndefined();
  });
});
