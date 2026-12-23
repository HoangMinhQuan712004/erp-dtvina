// The record of an item in a project of short forms (chủ dự án 2026-12-22, mau-xem-mat-hang): the stock stays on the
// left, the tabs are Tổng quan, Khai báo and Mã vạch, a service opens straight on what it is; and the lot, expiry and
// minimum and maximum boxes of the add form.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken } from '@nocobase/app-client';
import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { AuthenticationProvider } from '@nocobase/app-plugin-authentication/client';
import { authenticationClientToken } from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import type { RecordPageBundle } from '../../client/components/record-page/model.js';
import { FeaturesContext } from '../../client/lib/features.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { draftOf } from '../../client/pages/catalogs/form-model.js';
import { ItemShortForm } from '../../client/pages/catalogs/item-short.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { catalogRoutes } from '../../client/pages/catalogs/routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import type { AppClientRegisteredRoute } from '@nocobase/app-client';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (
  name: string,
  type: DescribedField['type'],
  extra: Partial<DescribedField> = {},
): DescribedField => ({
  name,
  type,
  title: `catalogs.fields.${name}`,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
  ...extra,
});

const description: DocumentTypeDescription = {
  key: 'item',
  kind: 'catalog',
  title: 'catalogs.types.item',
  subsystem: 'stock',
  statuses: [],
  fields: [
    field('code', 'string', { common: true, title: 'documents.columns.code' }),
    field('name', 'string', { required: true }),
    field('itemGroup', 'string'),
    field('uom', 'string'),
    field('defaultWarehouse', 'string'),
    field('standardPrice', 'decimal'),
    field('description', 'string'),
    field('note', 'string'),
    field('variantOf', 'string'),
    field('variantBasedOn', 'string'),
    field('itemType', 'choice', {
      default: 'goods',
      options: [
        { value: 'goods', title: 'catalogs.options.itemType.goods' },
        { value: 'service', title: 'catalogs.options.itemType.service' },
      ],
    }),
    field('isStockItem', 'boolean', { default: 'true' }),
    field('hasBatchNo', 'boolean', { default: 'false' }),
    field('hasExpiryDate', 'boolean', { default: 'false' }),
    field('shelfLifeInDays', 'integer'),
  ],
  lines: [
    {
      key: 'itemReorders',
      title: 'catalogs.lines.itemReorders',
      fields: [
        field('warehouse', 'string'),
        field('reorderLevel', 'decimal'),
        field('reorderQty', 'decimal'),
        field('maxLevel', 'decimal'),
        field('purpose', 'choice', {
          default: 'purchase',
          options: [
            { value: 'purchase', title: 'catalogs.options.purpose.purchase' },
            { value: 'transfer', title: 'catalogs.options.purpose.transfer' },
          ],
        }),
      ],
    },
  ],
} as never;

let itemType = 'goods';
const bundle = (): RecordPageBundle => ({
  record: {
    id: 'i1',
    code: 'MH-1',
    name: 'Paint',
    itemType,
    isStockItem: itemType === 'goods',
    active: true,
    updatedAt: '2026-12-22T03:00:00.000Z',
  },
  refs: { users: {}, units: {} },
  type: {
    key: 'item',
    kind: 'catalog',
    title: 'catalogs.types.item',
    tone: 'teal',
    subsystem: 'stock',
  },
  permissions: {
    update: true,
    delete: true,
    duplicate: true,
    changeOwner: false,
    cancel: false,
    comment: false,
  },
  process: null,
  related: { ancestors: [], descendants: [], pending: [] },
  approval: { taskId: null, hasRuns: false },
  commentCount: 0,
});

const house = (name: string, qty: number, need: number) => ({
  warehouse: name,
  warehouseName: name,
  qty,
  value: qty * 10,
  rate: 10,
  lastVoucherType: null,
  lastVoucherNo: null,
  lastVoucherNumber: null,
  level: 800,
  max: 2000,
  incoming: 0,
  need,
  lots: 0,
  expiring: 0,
});

const overview = {
  panel: {
    priced: true,
    itemCode: 'i1',
    uomName: 'kg',
    isStockItem: true,
    hasBatchNo: false,
    nextBatch: null,
    ledgerRows: 1,
    effectiveMethod: 'Moving Average',
    totalQty: 4020,
    totalValue: 40200,
    balances: [],
    factors: [],
  },
  warehouses: [house('Workshop', 620, 1380), house('Materials', 3400, 0)],
  recent: [
    {
      id: 'm1',
      date: '2026-12-21',
      voucherType: 'stockEntry',
      voucherNo: 'e1',
      voucherNumber: 'PXK-1',
      warehouseName: 'Workshop',
      qty: -420,
      after: 620,
    },
  ],
  prices: null,
};

const api = vi.fn((call: ApiCall) => {
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path.startsWith('me/tableSettings/'))
    return method === 'GET'
      ? { data: null }
      : new Response(null, { status: 204 });
  if (path === 'stock/items/i1/page')
    return {
      data: {
        ...bundle(),
        description,
        overview,
        activityCount: 1,
        priceLists: { total: 0, capped: false },
      },
    };
  if (path === 'documents/item/records')
    return { data: { items: [], refs: { users: {}, units: {} } } };
  if (path.startsWith('documents/item/records/i1/'))
    return { data: { items: [], nextCursor: null } };
  return new Response(null, { status: 404 });
});

function register(
  definition: AppClientRouteDefinition,
  base: string,
): AppClientRegisteredRoute {
  const source = definition as unknown as AppClientRegisteredRoute & {
    children?: AppClientRouteDefinition[];
  };
  const path = `${base}/${String(source.path).replace(/^\//u, '')}`;
  return {
    ...source,
    id: `test:${source.name}`,
    path,
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    children: source.children?.map((child) => register(child, path)),
  };
}

const place = catalogModule('stock')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'item')!;
const routes = [
  register(catalogRoutes(place, CATALOG_CONFIGS.item!), '/stock'),
];

const features = {
  status: 'ready' as const,
  answer: { disabled: ['fullEntry' as const] },
  reload: () => Promise.resolve(),
};

async function show(element: ReactElement, route: string) {
  return renderWithApp(
    <FeaturesContext.Provider value={features}>
      <AuthenticationProvider>{element}</AuthenticationProvider>
    </FeaturesContext.Provider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services(app) {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
          onSessionChange: () => () => {},
        } as never);
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
}

const openRecord = () =>
  show(
    <RouteTreeProvider routes={routes}>
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    `${routes[0].path}/i1`,
  );

beforeEach(() => {
  itemType = 'goods';
  api.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('the record of an item', () => {
  it('shows the stock on the left and on Tổng quan which warehouse is short', async () => {
    await openRecord();
    expect(
      await screen.findByRole('tab', { name: enUS.itemView.overviewTab }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: enUS.itemView.declareTab }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot=warehouse-card]'),
      ).toHaveLength(2),
    );
    expect(
      document.querySelector('[data-slot=warehouse-card][data-state=short]'),
    ).toHaveTextContent('1,380');
    expect(
      document.querySelector('[data-slot=warehouse-card][data-state=enough]'),
    ).toHaveTextContent(enUS.itemView.enough);
    expect(
      document.querySelector('[data-slot=item-on-hand]'),
    ).toHaveTextContent('4,020');
    expect(screen.getAllByText('PXK-1').length).toBeGreaterThan(0);
  });

  it('opens with one read of the record: nothing of a tab is asked before it is opened', async () => {
    await openRecord();
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-slot=warehouse-card]'),
      ).toHaveLength(2),
    );
    // Longer than the pause after which a barcode is checked.
    await new Promise((resolve) => setTimeout(resolve, 600));
    const asked = api.mock.calls
      .map(([call]) => call.path)
      // What the list under the drawer and the session ask for themselves, and the person's table settings.
      .filter(
        (path) =>
          ![
            'authorization/permissions',
            'documents/item',
            'documents/item/records',
            'print/access',
            'excel/types',
          ].includes(path) && !path.startsWith('me/tableSettings/'),
      );
    expect(asked).toEqual(['stock/items/i1/page']);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('tab', { name: new RegExp(enUS.doc.frame.logTab) }),
    );
    await waitFor(() =>
      expect(api.mock.calls.map(([call]) => call.path)).toContain(
        'documents/item/records/i1/activity',
      ),
    );
  });

  it('opens a service straight on what it is, with no stock', async () => {
    itemType = 'service';
    await openRecord();
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot=item-declare]'),
      ).not.toBeNull(),
    );
    expect(
      screen.queryByRole('tab', { name: enUS.itemView.overviewTab }),
    ).toBeNull();
    expect(document.querySelector('[data-slot=item-on-hand]')).toBeNull();
    expect(document.querySelector('[data-field=itemReorders]')).toBeNull();
  });
});

function AddForm({
  start,
}: {
  readonly start: Record<string, string>;
}): ReactElement {
  const [draft, setDraft] = useState(() => ({
    ...draftOf(description, undefined, start),
    lines: {
      itemReorders: [
        {
          key: 'r1',
          values: {
            purpose: 'purchase',
            reorderLevel: '50',
            reorderQty: '200',
          },
        },
      ],
    },
  }));
  return (
    <>
      <ItemShortForm
        place={place}
        config={CATALOG_CONFIGS.item!}
        description={description}
        draft={draft}
        onChange={setDraft}
        mode='create'
        idPrefix='add'
      />
      <output data-testid='draft'>{JSON.stringify(draft)}</output>
    </>
  );
}

describe('the stock card of the add form', () => {
  it('asks the days once the item keeps lots and has an expiry, and lets both go with the lots', async () => {
    const user = userEvent.setup();
    await show(<AddForm start={{ itemType: 'goods' }} />, '/');
    const words = enUS.shortForms.item;
    expect(screen.queryByRole('switch', { name: words.expiry })).toBeNull();
    await user.click(await screen.findByRole('switch', { name: words.lots }));
    await user.click(screen.getByRole('switch', { name: words.expiry }));
    await user.type(screen.getByLabelText(words.shelfLife), '365');
    const draft = () =>
      JSON.parse(screen.getByTestId('draft').textContent!) as {
        values: Record<string, string>;
        lines: { itemReorders: { values: Record<string, string> }[] };
      };
    expect(draft().values).toMatchObject({
      hasBatchNo: 'true',
      hasExpiryDate: 'true',
      shelfLifeInDays: '365',
    });
    // The first edit wrote the maximum an old row shows: minimum plus the quantity each time.
    expect(draft().lines.itemReorders[0].values).toMatchObject({
      maxLevel: '250',
      reorderQty: '',
    });
    // "With 40 left it asks for 210", up to 250.
    expect(
      document.querySelector('[data-slot=reorder-example]'),
    ).toHaveTextContent('210');
    await user.click(screen.getByRole('switch', { name: words.lots }));
    expect(draft().values).toMatchObject({
      hasBatchNo: 'false',
      hasExpiryDate: 'false',
      shelfLifeInDays: '',
    });
    expect(
      within(
        document.querySelector('[data-slot=lot-fields]') as HTMLElement,
      ).queryByRole('textbox'),
    ).toBeNull();
  });
});
