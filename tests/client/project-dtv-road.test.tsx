/** The six steps over a work order (`client/project/dtvina/plan/road.tsx`): where it stands, its papers, and one button at a time. */
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import type { RecordPageContextValue } from '../../client/components/record-page/context.js';
import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import {
  leading,
  stepPaperPath,
  type Road,
  type StepKey,
  type WorkStep,
} from '../../client/project/dtvina/plan/road-model.js';
import { nextAfter } from '../../client/project/dtvina/plan/next-after.js';
import PaperChain from '../../client/project/dtvina/plan/paper-chain.js';
import WorkRoad from '../../client/project/dtvina/plan/road.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const KEYS: readonly StepKey[] = [
  'release',
  'materials',
  'make',
  'check',
  'receive',
  'ship',
];
const step = (key: StepKey, values: Partial<WorkStep> = {}): WorkStep => ({
  key,
  state: 'waiting',
  done: null,
  total: null,
  byLine: false,
  operation: null,
  inspected: null,
  why: null,
  papers: [],
  ...values,
});
const steps = (
  values: Partial<Record<StepKey, Partial<WorkStep>>>,
): WorkStep[] => KEYS.map((key) => step(key, values[key]));

let road: Road;
let next: object;
let drafts: readonly object[];
let inspected: object | undefined;
const nothing = { materials: [], late: null, issued: null, held: null };
let unrestricted = true;
const page = {
  bundle: {
    record: {
      id: 'w1',
      status: 'approved',
      lines: { items: [], operations: [], products: [] },
    },
  },
  reload: () => undefined,
} as unknown as RecordPageContextValue;
const api = ({ path }: { readonly path: string }): unknown => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted, permissions: [] } };
  if (path === 'dtv/workOrders/w1/road') return { data: road };
  if (path === 'dtv/workOrders/w1/next') return { data: next };
  if (path === 'dtv/inspections/orders/w1') return { data: inspected };
  if (path.startsWith('documents/manufactureTransfer/records'))
    return { data: { items: drafts } };
  if (path === 'dtv/plan/papers/manufactureTransfer/w1')
    return {
      data: {
        works: [
          {
            type: 'workOrder',
            id: 'w9',
            number: 'LSX-9',
            step: {
              key: 'make',
              state: 'doing',
              operation: 'Phay',
              done: 0,
              total: 100,
            },
            why: null,
            plannedEnd: null,
            orders: [],
          },
        ],
        orders: road.orders,
      },
    };
  if (path === 'manufacturing/workOrders/w1/overview') return { data: {} };
  if (path.startsWith('documents/manufactureEntry/records'))
    return { data: { items: [] } };
  return { data: [] };
};
function Where() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}
const show = (element = <WorkRoad page={page} />) =>
  renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        {element}
        <Where />
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route: '/manufacturing/work-orders/w1',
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
  unrestricted = true;
  next = nothing;
  drafts = [];
  inspected = undefined;
  road = {
    id: 'w1',
    number: 'LSX-1',
    status: 'approved',
    uom: 'Cái',
    priority: 'urgent',
    assignee: 'Anh Tuấn',
    plannedEnd: null,
    finishedOn: null,
    orders: [
      {
        type: 'salesOrder',
        id: 'o1',
        number: 'DBH-1',
        customerId: 'c1',
        customerName: 'Cơ khí Bắc Ninh',
        due: '2099-01-10',
        contract: { type: 'dtvContract', id: 'h1', number: 'HD-1' },
      },
    ],
    steps: steps({
      release: { state: 'done' },
      materials: { state: 'doing', done: 3, total: 5 },
    }),
    ready: [],
  };
});

describe('the road of a work order', () => {
  it('says for whom it is made, each a link', async () => {
    await show();
    for (const [name, href] of [
      ['DBH-1', '/sales/orders/o1'],
      ['Cơ khí Bắc Ninh', '/sales/customers/c1'],
      ['HD-1', '/sales/contracts/h1'],
    ])
      expect(await screen.findByRole('link', { name })).toHaveAttribute(
        'href',
        expect.stringContaining(href),
      );
    expect(screen.getByText('Giao 10/01/2099')).toBeInTheDocument();
    expect(screen.getByText('Gấp')).toBeInTheDocument();
  });

  it('gives the step under way its figure and its button', async () => {
    await show();
    expect(await screen.findByText('Đã xuất 3/5 loại')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    await userEvent.click(
      screen.getByRole('button', { name: 'Xuất nguyên liệu cho xưởng' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '/manufacturing/transfers/new?source=workOrder%3Aw1',
    );
  });

  it('says why a step is held up and opens the paper that does it', async () => {
    const paper = {
      type: 'dtvInspection',
      id: 'k1',
      number: 'KCS-1',
      status: 'approved',
    };
    road = {
      ...road,
      steps: steps({
        release: { state: 'done' },
        materials: { state: 'done' },
        make: { state: 'done', operation: 'Mài', done: 100, total: 100 },
        check: {
          state: 'blocked',
          done: 2,
          total: 3,
          inspected: { operation: 'Mài', passed: 90, checked: 100 },
          why: { code: 'failed', count: 0, date: null, paper },
        },
      }),
    };
    await show();
    const held = (await screen.findAllByRole('listitem'))[3];
    expect(within(held).getByText('Bị chặn')).toBeInTheDocument();
    expect(within(held).getByText('Đã kiểm 2/3 công đoạn')).toBeInTheDocument();
    expect(within(held).getByText('Mài: đạt 90/100')).toBeInTheDocument();
    expect(within(held).getByRole('link', { name: 'KCS-1' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/inspections/k1'),
    );
  });

  it('sends to the customer just what is there', async () => {
    road = {
      ...road,
      steps: steps({ ship: { state: 'doing', done: 0, total: 100 } }),
      ready: [{ orderId: 'o1', lineId: 'l1', take: 60 }],
    };
    await show();
    // Of the order, which may be more than this work order makes.
    expect(await screen.findByText('Đơn đã giao 0/100')).toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Xuất kho giao khách' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '/stock/goods-issues/new?source=salesOrder%3Ao1&take=l1%3A60',
    );
  });

  it('of one that is done says when, and plans and inspects no more', async () => {
    inspected = { id: 'w1', open: true, holding: [], latest: null };
    road = {
      ...road,
      status: 'active',
      plannedEnd: '2026-12-31T03:00:00.000Z',
      steps: steps({ check: { state: 'doing' } }),
    };
    const { unmount } = await show();
    expect(
      await screen.findByText('Dự kiến xong 31/12/2026 10:00'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Kiểm chất lượng' }),
    ).toBeInTheDocument();
    unmount();
    road = {
      ...road,
      status: 'completed',
      finishedOn: '2026-12-30',
      steps: steps({
        check: { state: 'done' },
        ship: { state: 'doing', done: 0, total: 100 },
      }),
      ready: [{ orderId: 'o1', lineId: 'l1', take: 60 }],
    };
    await show();
    expect(await screen.findByText('Xong ngày 30/12/2026')).toBeInTheDocument();
    expect(screen.queryByText(/Dự kiến xong/u)).toBeNull();
    // The rights are read after the road: once they are, the goods can be sent, and there is nothing to inspect.
    await screen.findByRole('button', { name: 'Xuất kho giao khách' });
    expect(
      screen.queryByRole('button', { name: 'Kiểm chất lượng' }),
    ).toBeNull();
  });

  it('issues material from the step alone, and opens the newest draft by its number', async () => {
    const lack = {
      itemId: 'm1',
      itemName: 'Dao phay',
      uom: 'Cái',
      need: 100,
      inShop: 0,
      missing: 100,
    };
    next = {
      ...nothing,
      materials: [
        {
          itemId: 'm1',
          itemName: 'Dao phay',
          uom: 'Cái',
          need: 100,
          onHand: 100,
          coming: 0,
          held: 0,
          holders: [],
          short: 0,
          unserved: 0,
          rivals: [],
          missing: 0,
          papers: [],
        },
      ],
      issued: { none: true, goods: [] },
      held: { qty: 100, uom: 'Cái', lacking: [lack] },
    };
    const { unmount } = await show();
    expect(
      await screen.findByText('Lệnh này chưa xuất nguyên liệu cho xưởng'),
    ).toBeInTheDocument();
    await screen.findByRole('button', { name: 'Xuất nguyên liệu cho xưởng' });
    expect(screen.getAllByText('Xuất nguyên liệu cho xưởng')).toHaveLength(1);
    unmount();

    drafts = [
      { id: 't2', number: 'XNL-2' },
      { id: 't1', number: 'XNL-1' },
    ];
    await show();
    const note = await screen.findByText(/Có 2 phiếu xuất nháp/u);
    expect(note.textContent).toBe(
      'Có 2 phiếu xuất nháp, chưa xác nhận nên xưởng chưa nhận nguyên liệu trong đó. Dùng phiếu mới nhất XNL-2. Phiếu thừa, mở ra xóa đi: XNL-1.',
    );
    expect(screen.queryByText('Xuất nguyên liệu cho xưởng')).toBeNull();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Mở phiếu XNL-2' }),
    );
    expect(
      await screen.findByText('/manufacturing/transfers/t2'),
    ).toBeVisible();
  });

  it('says for which order the goods in the warehouse are kept, with no button to send them', async () => {
    const paper = {
      type: 'salesOrder',
      id: 'o24',
      number: 'DBH-24',
      status: '',
    };
    road = {
      ...road,
      steps: steps({
        ship: {
          done: 0,
          total: 10,
          why: { code: 'held', count: 6, date: null, paper },
        },
      }),
    };
    await show();
    const ship = (await screen.findAllByRole('listitem'))[5];
    expect(within(ship).getByText('Chưa tới')).toBeInTheDocument();
    expect(ship.textContent).toContain('6 trong kho đang giữ cho DBH-24');
    expect(within(ship).getByRole('link', { name: 'DBH-24' })).toHaveAttribute(
      'href',
      expect.stringContaining('/sales/orders/o24'),
    );
    expect(within(ship).queryByRole('button')).toBeNull();
  });

  it('of a cancelled order still says for whom it was made, and no step', async () => {
    road = { ...road, status: 'cancelled' };
    await show();
    expect(await screen.findByRole('link', { name: 'DBH-1' })).toHaveAttribute(
      'href',
      expect.stringContaining('/sales/orders/o1'),
    );
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.queryByText('Gấp')).toBeNull();
  });

  it('names who does the step to a person who may not', async () => {
    unrestricted = false;
    await show();
    expect(
      await screen.findByText('Bộ phận Kho làm bước này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('leads with the first step under way, not with one held up for want of material', () => {
    const all = new Set(KEYS);
    expect(
      leading(
        steps({ materials: { state: 'blocked' }, make: { state: 'doing' } }),
        all,
      ),
    ).toBe('make');
    expect(leading(steps({ check: { state: 'blocked' } }), all)).toBe('check');
    expect(leading(steps({}), all)).toBeUndefined();
    expect(
      stepPaperPath({
        type: 'dtvGoodsIssue',
        id: null,
        number: null,
        status: 'approved',
      }),
    ).toBeUndefined();
  });
});

describe('a paper of the workshop', () => {
  it('says what it belongs to, and once confirmed what comes next and who does it', async () => {
    await show(<PaperChain type='manufactureTransfer' page={page} />);
    expect(await screen.findByRole('link', { name: 'LSX-9' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/work-orders/w9'),
    );
    expect(screen.getByRole('link', { name: 'DBH-1' })).toBeInTheDocument();
    expect(screen.getByText('Xưởng làm Phay.')).toBeInTheDocument();
  });

  it('sends the work to who frees it when a step is held up', () => {
    const at = (values: Partial<WorkStep>, why: string | null = null) => ({
      step: step('materials', values),
      why,
    });
    expect(
      nextAfter('manufactureTransfer', at({ state: 'blocked' }, 'waits')),
    ).toBe('waits');
    expect(nextAfter('dtvInspection', at({ state: 'doing' }))).toBe(
      'materials',
    );
    expect(nextAfter('materialRequest', at({ state: 'doing' }))).toBe(
      'request',
    );
    expect(nextAfter('dtvGoodsIssue', { step: null, why: null })).toBe(
      'collect',
    );
    expect(nextAfter('manufactureEntry', { step: null, why: null })).toBe(
      'over',
    );
  });
});
