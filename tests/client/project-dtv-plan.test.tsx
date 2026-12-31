/** Kế hoạch sản xuất on screen (`client/project/dtvina/plan/`): the figures that filter, the two tabs, and releasing an order. */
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
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import { chosenLines } from '../../client/project/dtvina/order/first-lines.js';
import {
  boxOf,
  clockOf,
  countsOf,
  momentOf,
  ordersShown,
  type PlanOrder,
  type WaitingLine,
} from '../../client/project/dtvina/plan/model.js';
import PlanPage from '../../client/project/dtvina/plan/page.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const line = (values: Partial<WaitingLine> = {}): WaitingLine => ({
  lineId: 'l1',
  order: {
    type: 'salesOrder',
    id: 'o1',
    number: 'DBH-1',
    customerName: 'Cơ khí Bắc Ninh',
    due: '2099-01-10',
  },
  itemId: 'i1',
  itemName: 'Mặt bích',
  uom: 'Cái',
  ordered: 100,
  delivered: 20,
  stock: 10,
  working: 30,
  buying: 0,
  toMake: 40,
  due: '2099-01-10',
  bom: { state: 'ready', id: null },
  works: [],
  ...values,
});
const order = (values: Partial<PlanOrder> = {}): PlanOrder => ({
  id: 'w1',
  number: 'LSX-1',
  status: 'draft',
  released: false,
  priority: 'normal',
  assignee: null,
  note: null,
  itemName: 'Mặt bích',
  qty: 40,
  uom: 'Cái',
  orders: [line().order],
  start: '2099-01-02',
  end: '2099-01-08',
  minutes: 660,
  machines: { named: 1, total: 2 },
  plannedEnd: null,
  material: { state: 'enough', count: 0, date: null },
  late: null,
  lateBy: null,
  canEdit: true,
  ...values,
});

let lines: WaitingLine[];
let orders: PlanOrder[];
let may = true;
const sent: ApiCall[] = [];
const api = (call: ApiCall): unknown => {
  const { path } = call;
  if (path === 'authorization/permissions')
    return {
      data: may
        ? { unrestricted: true, permissions: [] }
        : { unrestricted: false, permissions: [] },
    };
  if (path === 'dtv/plan/lines') return { data: lines };
  if (path === 'dtv/plan/orders') return { data: orders };
  if (path.startsWith('dtv/plan/')) {
    sent.push(call);
    return path.endsWith('/release')
      ? { data: { status: 'approved' } }
      : {
          data: { operations: [], materials: [], stations: [], people: [] },
        };
  }
  return { data: [] };
};
const show = (route = '/manufacturing/plan') =>
  renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <PlanPage />
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route,
      locale: 'vi-VN',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: { ...viVN } },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        } as never);
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );

beforeEach(() => {
  lines = [line()];
  orders = [order()];
  may = true;
  sent.length = 0;
});

describe('the figures of the plan', () => {
  const draft = order();
  const short = order({
    id: 'w2',
    material: { state: 'missing', count: 2, date: null },
  });
  const released = order({
    id: 'w3',
    status: 'active',
    released: true,
    late: 'over',
    material: { state: 'waits', count: 1, date: '2099-01-05' },
  });

  it('count what pressing them leaves on screen, orders at work too', () => {
    const all = [draft, short, released];
    expect(countsOf([line()], all)).toEqual({
      lines: 1,
      orders: 2,
      short: 2,
      late: 1,
    });
    expect(ordersShown(all, 'short').map(({ id }) => id)).toEqual(['w2', 'w3']);
    expect(ordersShown(all, undefined).map(({ id }) => id)).toEqual([
      'w1',
      'w2',
    ]);
  });

  it('open the box of work orders with the lines chosen, never one without a BOM', () => {
    expect(
      boxOf([
        line(),
        line({
          lineId: 'l2',
          toMake: 5,
          order: { ...line().order, id: 'o2' },
        }),
        line({ lineId: 'l3', bom: { state: 'none', id: null } }),
      ]),
    ).toEqual({ orderId: 'o1', first: { l1: 40, l2: 5 } });
    expect(boxOf([line({ bom: { state: 'none', id: null } })])).toBeUndefined();
    // Somebody made an order meanwhile: no more than the box still offers.
    expect(
      chosenLines(
        { l1: 40, l2: 5 },
        new Map([
          ['l1', 25],
          ['l2', 0],
        ]),
      ),
    ).toEqual({ l1: '25' });
  });

  it('read and write an hour on the clock of the company', () => {
    expect(clockOf('2027-03-01T00:30:00.000Z')).toEqual({
      day: '2027-03-01',
      time: '07:30',
    });
    expect(clockOf(null)).toEqual({ day: '', time: '' });
    expect(momentOf('2027-03-01', '')).toBe('2027-03-01T07:30:00+07:00');
  });
});

describe('the page of the plan', () => {
  it('says of each line what is left to make, and offers a BOM where there is none', async () => {
    lines = [
      line(),
      line({
        lineId: 'l2',
        itemName: 'Trục',
        bom: { state: 'none', id: null },
      }),
    ];
    await show();
    expect(await screen.findAllByText('40 cái')).not.toHaveLength(0);
    expect(screen.getByText('Mặt bích')).toBeInTheDocument();
    expect(screen.getByText('Chưa có BOM')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tạo BOM' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/boms/new?itemId=i1'),
    );
    expect(screen.getAllByRole('button', { name: 'Lên lệnh' })).toHaveLength(1);
  });

  it('a figure pressed shows just its orders', async () => {
    orders = [
      order(),
      order({
        id: 'w2',
        number: 'LSX-2',
        material: { state: 'missing', count: 2, date: null },
      }),
    ];
    await show();
    const figures = await screen.findByRole('group', {
      name: 'Việc của kế hoạch',
    });
    await userEvent.click(
      await within(figures).findByRole('button', {
        name: /Thiếu nguyên liệu/u,
      }),
    );
    expect(await screen.findByText('Thiếu 2 loại')).toBeInTheDocument();
    expect(screen.getByText('LSX-2')).toBeInTheDocument();
    expect(screen.queryByText('LSX-1')).toBeNull();
  });

  it('releases an order with its material at once, and asks first for one without', async () => {
    orders = [order()];
    const { unmount } = await show('/manufacturing/plan?tab=orders');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Phát hành' }),
    );
    expect(sent.map(({ path }) => path)).toContain(
      'dtv/plan/orders/w1/release',
    );
    unmount();

    sent.length = 0;
    orders = [order({ material: { state: 'missing', count: 1, date: null } })];
    await show('/manufacturing/plan?tab=orders');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Phát hành' }),
    );
    const anyway = await screen.findByRole('button', {
      name: /Vẫn phát hành/u,
    });
    expect(sent.map(({ path }) => path)).not.toContain(
      'dtv/plan/orders/w1/release',
    );
    await userEvent.click(anyway);
    expect(sent.map(({ path }) => path)).toContain(
      'dtv/plan/orders/w1/release',
    );
  });

  it('offers nothing to change to a person who may only read', async () => {
    may = false;
    orders = [order({ canEdit: false })];
    await show('/manufacturing/plan?tab=orders');
    expect(
      await screen.findByText('Bộ phận Sản xuất phát hành'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Phát hành' })).toBeNull();
  });
});
