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
import {
  barOf,
  lanesOf,
  mondayOf,
  placeOf,
  rowsOf,
  type Board,
  type BoardWork,
} from '../../client/project/dtvina/plan/board-model.js';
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
import { closedBy } from '../../server/features/closed.js';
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
  beyond: null,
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

let board: Board;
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
  if (path === 'manufacturing/salesOrders/o1/makeLines')
    return {
      data: {
        order: { id: 'o1', number: 'DBH-1', deliveryDate: '2099-01-10' },
        lines: [
          {
            lineId: 'l1',
            orderId: 'o1',
            orderNumber: 'DBH-1',
            customerName: null,
            deliveryDate: '2099-01-10',
            itemId: 'i1',
            itemName: 'Mặt bích',
            imageFileId: null,
            group: null,
            ordered: 100,
            usable: 0,
            uom: 'Cái',
            made: 30,
            workOrders: [],
            steps: '',
          },
        ],
        submitLabel: 'confirm',
        canCreateBom: true,
        hasOthers: false,
      },
    };
  if (path === 'manufacturing/workOrders/make') {
    sent.push(call);
    return {
      data: [{ id: 'w9', number: 'LSX-9', status: 'draft', lineIds: ['l1'] }],
    };
  }
  if (path.startsWith('dtv/plan/board')) return { data: board };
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
  board = { works: [], blocks: [], stations: [], unplanned: [] };
  lines = [line()];
  orders = [order()];
  may = true;
  sent.length = 0;
});

describe('the days of a work order', () => {
  it('are both open here: the plan writes them on the order itself', () => {
    const { fields } = closedBy(PROJECT_CEILING).hiddenFields.workOrder ?? {
      fields: [],
    };
    // The box is still closed that the short form leaves to the server.
    expect(fields).toContain('wipWarehouseId');
    expect(fields).not.toContain('plannedStartDate');
    expect(fields).not.toContain('expectedEndDate');
  });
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
    // The one a link opens is there, whatever it is.
    expect(ordersShown(all, undefined, 'w3')).toHaveLength(3);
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
    // No more than the core makes work orders for, and nothing where it makes none.
    const works = [{ type: 'workOrder', id: 'w1', number: 'LSX-1' }] as const;
    expect(boxOf([line({ beyond: { qty: 15, works } })])).toEqual({
      orderId: 'o1',
      first: { l1: 25 },
    });
    expect(boxOf([line({ beyond: { qty: 40, works } })])).toBeUndefined();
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

const work = (values: Partial<BoardWork> = {}): BoardWork => ({
  orderId: 'w1',
  number: 'LSX-1',
  itemName: 'Mặt bích',
  priority: 'normal',
  end: '2027-03-05',
  late: false,
  place: 0,
  operationName: 'Phay',
  stationId: 'm1',
  person: null,
  // Monday 07:30 to Tuesday 08:27, a tenth of the day.
  from: '2027-03-01T00:30:00.000Z',
  to: '2027-03-02T01:27:00.000Z',
  status: 'pending',
  clash: false,
  ...values,
});

describe('the calendar', () => {
  it('draws a day as wide as the hours of the workshop', () => {
    expect(mondayOf('2027-03-07')).toBe('2027-03-01');
    expect(mondayOf('2027-03-01')).toBe('2027-03-01');
    expect(placeOf('2027-03-01T00:30:00.000Z', '2027-03-01')).toBe(0);
    expect(placeOf('2027-03-02T01:27:00.000Z', '2027-03-01')).toBeCloseTo(1.1);
    // Nine in the evening stands at the end of its day.
    expect(placeOf('2027-03-01T14:00:00.000Z', '2027-03-01')).toBe(1);
    const bar = barOf(work(), '2027-03-01', 10);
    expect(bar?.left).toBe(0);
    expect(bar?.width).toBeCloseTo(0.11);
    // Begun before the first day it is cut there; over before it, it is not drawn.
    expect(barOf(work(), '2027-03-02', 10)?.width).toBeCloseTo(0.01);
    expect(barOf(work(), '2027-03-08', 7)).toBeUndefined();
  });

  it('puts works at one hour on lanes of their own, and uses a lane again', () => {
    const at = (from: string, to: string) => ({ from, to });
    expect(
      lanesOf([
        at('2027-03-01T00:30:00Z', '2027-03-01T03:00:00Z'),
        at('2027-03-01T01:00:00Z', '2027-03-01T02:00:00Z'),
        at('2027-03-01T02:00:00Z', '2027-03-01T04:00:00Z'),
      ]),
    ).toEqual([0, 1, 1]);
  });

  it('shows every machine, a free one too, and last the work given to none', () => {
    const shown = rowsOf(
      {
        works: [work(), work({ place: 1, stationId: null })],
        blocks: [
          {
            stationId: 'm2',
            kind: 'repair',
            machine: 'Máy mài',
            from: '2027-03-01T00:30:00Z',
            to: '2027-03-01T10:00:00Z',
          },
        ],
        stations: [
          { id: 'm1', name: 'Phay 1' },
          { id: 'm2', name: 'Mài 1' },
        ],
        unplanned: [],
      },
      'machine',
    );
    expect(
      shown.map(({ key, works, blocks }) => [key, works.length, blocks.length]),
    ).toEqual([
      ['m1', 1, 0],
      ['m2', 0, 1],
      ['', 1, 0],
    ]);
  });

  it('opens the work order from its bar, says it is late or on a machine twice, and what has no hours', async () => {
    board = {
      works: [work({ late: true, clash: true })],
      blocks: [],
      stations: [],
      unplanned: [{ type: 'workOrder', id: 'w7', number: 'LSX-7' }],
    };
    await show('/manufacturing/plan?tab=calendar&from=2027-03-01&span=7');
    const bar = await screen.findByRole('link', {
      name: /LSX-1, Phay, 01\/03\/2027 07:30 đến 02\/03\/2027 08:27, lệnh trễ hạn, trùng giờ trên máy này/u,
    });
    expect(bar).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/work-orders/w1'),
    );
    expect(screen.getByRole('link', { name: 'LSX-7' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/plan?tab=orders&order=w7'),
    );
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
    // The rights are read after the lines.
    expect(
      await screen.findByRole('link', { name: 'Tạo BOM' }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/boms/new?itemId=i1'),
    );
    expect(
      await screen.findAllByRole('button', { name: 'Lên lệnh' }),
    ).toHaveLength(1);
  });

  it('keeps new work orders in the plan first, says their numbers and shows the orders to release', async () => {
    const view = await show();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Lên lệnh' }),
    );
    const box = await screen.findByRole('dialog');
    await userEvent.click(
      await within(box).findByRole('checkbox', { name: 'Mặt bích' }),
    );
    expect(
      within(box).getByRole('button', { name: 'Tạo và phát hành luôn' }),
    ).toBeEnabled();
    await userEvent.click(
      within(box).getByRole('button', { name: 'Đưa vào kế hoạch' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Phát hành' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.stringify(view.toasts())).toContain(
      'Đã đưa vào kế hoạch: LSX-9.',
    );
    expect(
      sent.find(({ path }) => path === 'manufacturing/workOrders/make')?.json,
    ).toMatchObject({ lines: [{ lineId: 'l1', qty: 70 }], send: false });
  });

  it('offers no work order the core refuses: says which made it all, and the way out', async () => {
    lines = [
      line({
        beyond: {
          qty: 40,
          works: [{ type: 'workOrder', id: 'w5', number: 'LSX-5' }],
        },
      }),
    ];
    await show();
    expect(
      await screen.findByText(
        'Lệnh của đơn đã đủ số đặt mà vẫn thiếu 40 cái, nên không lên thêm lệnh cho đơn này được.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'LSX-5' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/work-orders/w5'),
    );
    // The rights are read after the lines.
    expect(
      await screen.findByRole('link', { name: 'Tạo lệnh làm bù 40 cái' }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining(
        '/manufacturing/work-orders/new?itemId=i1&qty=40',
      ),
    );
    expect(screen.queryByRole('button', { name: 'Lên lệnh' })).toBeNull();
  });

  it('shows the days of an order on hold or waiting for approval, which the core refuses to change, as text', async () => {
    const start = /^Bắt đầu LSX-1/u;
    const { unmount } = await show('/manufacturing/plan?tab=orders');
    expect(await screen.findAllByLabelText(start)).not.toHaveLength(0);
    unmount();
    orders = [order({ status: 'paused', released: true })];
    await show('/manufacturing/plan?tab=orders&order=w1');
    expect(await screen.findAllByText('02/01/2099')).not.toHaveLength(0);
    expect(screen.queryByLabelText(start)).toBeNull();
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
