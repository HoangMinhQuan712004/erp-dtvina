// So sánh báo giá on screen (client/pages/purchasing/quote/comparison.tsx): the lowest of each line is chosen, the server
// adds up what the person picks, "Chọn hết" takes one supplier, and the button sends the lines on screen. The figures
// are the specification's example (docs/design/mua-hang-fields/dot-3, mục 5).
import { apiClientToken } from '@nocobase/app-client';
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
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import ComparisonPage from '../../client/pages/purchasing/quote/comparison.js';
import packageMetadata from '../../package.json' with { type: 'json' };

vi.mock('../../client/pages/purchasing/shared-hooks.js', () => ({
  usePurchaseDefaults: () => ({ companyCurrency: 'VND' }),
}));
vi.mock('../../client/pages/stock/catalog-rows.js', () => ({
  useCatalogRows: () => ({ rows: [], name: () => 'Main' }),
}));
vi.mock('../../client/pages/purchasing/quote/dialogs.js', () => ({
  WarehouseDialog: () => null,
}));

const SUPPLIERS = ['Minh Phat', 'Dong Tam', 'Phu Thanh'];
const LINES = [
  { id: 'xm', qty: 1600, prices: [80000, 79000, 81000] },
  { id: 'cat', qty: 60, prices: [420000, 405000, 410000] },
  { id: 'da', qty: 60, prices: [380000, 372000, null] },
  { id: 'gach', qty: 20000, prices: [1250, 1280, 1220] },
] as const;

const cellId = (line: string, at: number) => `${line}-${at}`;
const priceOf = (quotationItemId: string) => {
  const [id, at] = quotationItemId.split('-');
  const line = LINES.find((one) => one.id === id)!;
  return line.prices[Number(at)]! * line.qty;
};
const lowest = LINES.map((line) => {
  const found = Math.min(...line.prices.filter((value) => value !== null));
  return {
    requestItemId: line.id,
    quotationItemId: cellId(line.id, line.prices.indexOf(found as never)),
  };
});

function comparison(picks: typeof lowest) {
  const total = picks.reduce(
    (all, one) => all + priceOf(one.quotationItemId),
    0,
  );
  const used = [
    ...new Set(picks.map((one) => Number(one.quotationItemId.split('-')[1]))),
  ];
  return {
    id: 'r1',
    number: 'RFQ-1',
    currency: 'VND',
    priced: true,
    rows: LINES.map((line) => ({
      requestItemId: line.id,
      item: { id: line.id, name: `Item ${line.id}` },
      stockUom: { id: 'u', name: 'unit' },
      neededQty: line.qty,
      orderedQty: 0,
      remainingQty: line.qty,
      cells: line.prices.map((price, at) => ({
        quotationId: `q${at}`,
        quotationItemId: price === null ? null : cellId(line.id, at),
        quoted: price !== null,
        price,
        amount: price === null ? null : price * line.qty,
        lowest: lowest.some(
          (one) => one.quotationItemId === cellId(line.id, at),
        ),
        selectable: price !== null,
        picked: picks.some(
          (one) => one.quotationItemId === cellId(line.id, at),
        ),
      })),
    })),
    quotations: SUPPLIERS.map((name, at) => ({
      id: `q${at}`,
      number: `SQ-${at}`,
      supplier: { id: `s${at}`, name },
      validTill: '2026-12-25',
      expired: false,
      deliveryDays: 3,
      paymentTerms: null,
      currency: 'VND',
    })),
    waiting: [],
    singles: SUPPLIERS.map((name, at) => {
      const complete = LINES.every((line) => line.prices[at] !== null);
      const sum = LINES.reduce(
        (all, line) => all + (line.prices[at] ?? 0) * line.qty,
        0,
      );
      return {
        quotationId: `q${at}`,
        supplier: { id: `s${at}`, name },
        total: sum,
        missing: complete ? [] : ['Item da'],
        complete,
        expired: false,
        difference: complete ? sum - total : null,
        ordersSaved: complete ? used.length - 1 : null,
        picks: LINES.flatMap((line) =>
          line.prices[at] === null
            ? []
            : [
                {
                  requestItemId: line.id,
                  quotationItemId: cellId(line.id, at),
                },
              ],
        ),
      };
    }),
    chosen: {
      picks,
      bySupplier: used.map((at) => ({
        supplier: { id: `s${at}`, name: SUPPLIERS[at] },
        total: picks
          .filter((one) => one.quotationItemId.endsWith(`-${at}`))
          .reduce((all, one) => all + priceOf(one.quotationItemId), 0),
      })),
      total,
      orderCount: used.length,
    },
    footnotes: [],
    actions: {
      createOrders: {
        shown: true,
        enabled: true,
        reason: null,
        count: used.length,
        needsWarehouse: false,
      },
    },
  };
}

const sent: { path: string; json: unknown }[] = [];
// Without the "Giá" information group the server sends no price, no amount and no total.
let blind = false;
const unpriced = (data: ReturnType<typeof comparison>) => ({
  ...data,
  priced: false,
  rows: data.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({
      ...cell,
      price: null,
      amount: null,
      lowest: false,
      picked: false,
      selectable: false,
    })),
  })),
  singles: data.singles.map((one) => ({
    ...one,
    total: null,
    difference: null,
  })),
  chosen: { picks: [], bySupplier: [], total: null, orderCount: 0 },
  actions: {
    createOrders: {
      ...data.actions.createOrders,
      enabled: false,
      reason: 'noPrice',
    },
  },
});
const api = vi.fn(({ method, path, json }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        roles: [],
        pages: [],
        resources: [],
      } as unknown as AuthorizationSnapshot,
    };
  if (path === 'purchasing/rfqs/r1/comparison') {
    const data = comparison(
      method === 'POST' ? (json as { picks: typeof lowest }).picks : lowest,
    );
    return { data: blind ? unpriced(data) : data };
  }
  if (path === 'documents/requestForQuotation/records/r1')
    return { data: { scheduleDate: '2026-12-26' } };
  if (path === 'purchasing/rfqs/r1/comparison/createOrders') {
    sent.push({ path, json });
    return {
      data: [
        { id: 'o1', number: 'PO-1' },
        { id: 'o2', number: 'PO-2' },
      ],
    };
  }
  return new Response(null, { status: 404 });
});

const show = () =>
  renderWithApp(
    <Routes>
      <Route
        path='/purchasing/rfqs/:id/comparison'
        element={<ComparisonPage />}
      />
      <Route path='/purchasing/purchase-orders' element={<p>orders list</p>} />
    </Routes>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      route: '/purchasing/rfqs/r1/comparison',
      services: (app) =>
        app.container.singleton(
          authorizationClientToken,
          () => new AuthorizationClient(app.container.resolve(apiClientToken)),
        ),
    },
  );

const total = () =>
  document.querySelector('[data-slot=comparison-total]')?.textContent;

beforeEach(() => {
  sent.length = 0;
  blind = false;
});

describe('the comparison of quotations', () => {
  it('chooses the lowest of each line, adds up a new choice and orders what is on screen', async () => {
    const user = userEvent.setup();
    await show();

    await waitFor(() => expect(total()).toBe('197,420,000 VND'));
    expect(
      screen.getByText(
        /Buying all from Dong Tam costs only 1,200,000 VND more/u,
      ),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Take all from Dong Tam' }),
    );
    await waitFor(() => expect(total()).toBe('198,620,000 VND'));
    await user.click(
      screen.getByRole('button', { name: 'Make purchase orders (1)' }),
    );

    await waitFor(() => expect(sent).toHaveLength(1));
    const { picks } = sent[0].json as { picks: { quotationItemId: string }[] };
    expect(picks.map((one) => one.quotationItemId).sort()).toEqual([
      'cat-1',
      'da-1',
      'gach-1',
      'xm-1',
    ]);
  });

  it('gives a line with no price no choice', async () => {
    await show();
    await waitFor(() => expect(total()).toBe('197,420,000 VND'));
    const table = screen.getByRole('table');
    expect(within(table).getByText('Not quoted')).toBeInTheDocument();
    expect(within(table).getAllByRole('radio')).toHaveLength(11);
  });

  it('shows no money to a person who may not see prices', async () => {
    blind = true;
    await show();
    await screen.findByRole('table');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/80,000|197,420,000|VND/u);
    expect(
      screen.getByRole('button', { name: 'Make purchase order' }),
    ).toBeDisabled();
  });
});
