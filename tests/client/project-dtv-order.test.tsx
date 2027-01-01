/**
 * "Việc tiếp theo" over a sales order (`client/project/dtvina/order/`): the sentence of each line, the one button, who does the
 * step when the person may not, and the core's boxes and columns made one.
 */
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
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import type { DocLineColumn } from '../../client/components/document-form/index.js';
import type { RecordPageContextValue } from '../../client/components/record-page/context.js';
import type { ViewStep } from '../../client/components/short-form/view.js';
import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import { plainWords } from '../../client/project/dtvina/locales/plain-words.js';
import {
  groupsOf,
  missingWords,
  sentencesOf,
  shipPath,
  stateOf,
  type MaterialNeed,
  type NextLine,
  type OrderNext,
} from '../../client/project/dtvina/order/model.js';
import { missingLines } from '../../client/project/dtvina/order/first-lines.js';
import { OrderNextSteps } from '../../client/project/dtvina/order/next-steps.js';
import {
  oneIssueColumn,
  oneIssueStep,
} from '../../client/project/dtvina/order/one-issue.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const line = (values: Partial<NextLine>): NextLine => ({
  lineId: 'l1',
  itemId: 'i1',
  itemName: 'Thép SKD11',
  uom: 'Kg',
  step: 'buy',
  left: 3636,
  onHand: 807,
  held: 0,
  rivals: [],
  bought: true,
  missing: 2829,
  uncovered: 2829,
  beyond: null,
  take: 807,
  ready: 807,
  covered: 0,
  paper: null,
  morePapers: 0,
  work: null,
  elsewhere: null,
  works: [],
  ...values,
});
const all = line({ step: 'ship', missing: 0, uncovered: 0 });

const metal: MaterialNeed = {
  itemId: 'm1',
  itemName: 'Dao phay',
  uom: 'Cái',
  need: 134,
  onHand: 60,
  coming: 40,
  held: 0,
  holders: [],
  short: 74,
  unserved: 74,
  rivals: [],
  missing: 34,
  papers: [],
};
let next: OrderNext;
let may = true;
const sent: ApiCall[] = [];
const api = (call: ApiCall): unknown => {
  const { path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: may, permissions: [] } };
  if (path === 'dtv/orders/o1/next') return { data: next };
  if (path === 'dtv/orders/o1/request') {
    sent.push(call);
    return { data: { id: 'r1', number: 'YCVT-1', made: true } };
  }
  return { data: [] };
};

function Where() {
  const { pathname } = useLocation();
  return <output>{pathname}</output>;
}
const page = {
  bundle: { record: { id: 'o1', status: 'approved' } },
} as unknown as RecordPageContextValue;
const show = () =>
  renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <OrderNextSteps kind='order' page={page} />
        <Where />
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route: '/sales/orders/o1',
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
  next = {
    step: 'lines',
    makes: false,
    lines: [line({})],
    materials: [],
  };
  may = true;
  sent.length = 0;
});

describe('what an order waits for', () => {
  it('names the work order that makes a line, its step and its day, as a link', async () => {
    next = {
      ...next,
      lines: [
        line({
          step: 'making',
          works: [
            {
              id: 'w1',
              number: 'LSX-1',
              end: '2099-01-08',
              plannedEnd: '2099-01-05T02:00:00.000Z',
              step: {
                key: 'make',
                state: 'doing',
                operation: 'Phay',
                done: 40,
                total: 100,
              },
            },
          ],
        }),
      ],
    };
    await show();
    expect(await screen.findByRole('link', { name: 'LSX-1' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manufacturing/work-orders/w1'),
    );
    expect(
      screen.getByText(
        /đang ở bước Gia công, Phay 40\/100, dự kiến xong 05\/01\/2099 09:00/u,
      ),
    ).toBeInTheDocument();
  });

  it('says how much, why and what to do, and the button does it and opens the request', async () => {
    await show();
    expect(
      await screen.findByText(
        'Cần 3.636 kg, kho có 807, thiếu 2.829. Hàng này mua về bán: đề xuất mua thêm. Có thể giao trước 807 kg.',
      ),
    ).toBeInTheDocument();
    // `Button` drawn as a link keeps the role of a button.
    expect(
      (await screen.findByText('Xuất trước 807 kg')).closest('a'),
    ).toHaveAttribute('href', expect.stringContaining('take=l1%3A807'));
    await userEvent
      .setup()
      .click(
        await screen.findByRole('button', { name: 'Đề xuất mua 2.829 kg' }),
      );
    expect(
      await screen.findByText('/purchasing/material-requests/r1'),
    ).toBeInTheDocument();
    expect(sent.map((call) => call.json)).toEqual([{ kind: 'goods' }]);
  });

  it('never offers goods kept for another order: says how many and for which, with no way to send them', async () => {
    next = {
      step: 'lines',
      makes: false,
      lines: [
        line({
          uom: 'Cái',
          left: 10,
          onHand: 6,
          ready: 0,
          take: 0,
          missing: 10,
          uncovered: 10,
          held: 6,
          rivals: [
            {
              type: 'salesOrder',
              id: 'o24',
              number: 'DBH-2026-00024',
              need: 6,
              earlier: false,
            },
          ],
        }),
      ],
      materials: [],
    };
    await show();
    expect(
      await screen.findByText(
        'Cần 10 cái, còn thiếu 10. 6 cái trong kho đang giữ cho DBH-2026-00024. Hàng này mua về bán: đề xuất mua thêm.',
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Đề xuất mua 10 cái' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Xuất trước|Xuất kho giao khách/u)).toBeNull();
  });

  it('says in red what material is missing, with the button that asks for just that', async () => {
    const make = line({ step: 'make', uom: 'Cái', ready: 0, take: 0 });
    next = {
      step: 'lines',
      makes: true,
      lines: [make],
      materials: [
        metal,
        {
          ...metal,
          itemId: 'm2',
          itemName: 'Túi',
          short: 0,
          unserved: 0,
          missing: 0,
        },
      ],
    };
    await show();
    expect(
      await screen.findByText(
        'Dao phay thiếu 34 cái (cần 134, có 60, đã đặt hoặc đề xuất 40).',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Túi/u)).toBeNull();
    await userEvent
      .setup()
      .click(
        await screen.findByRole('button', { name: 'Đề xuất mua loại này' }),
      );
    await screen.findByText('/purchasing/material-requests/r1');
    expect(sent.map((call) => call.json)).toEqual([
      { kind: 'materials', lines: ['l1'] },
    ]);
  });

  it('says why no more work orders can be made for a line, in place of the button', async () => {
    const make = line({
      step: 'make',
      uom: 'Cái',
      bought: false,
      uncovered: 60,
    });
    next = { step: 'lines', makes: true, lines: [make], materials: [] };
    const { unmount } = await show();
    expect(
      await screen.findByRole('button', { name: 'Lập lệnh sản xuất' }),
    ).toBeInTheDocument();
    unmount();
    next = {
      ...next,
      lines: [
        {
          ...make,
          beyond: {
            qty: 60,
            works: [{ type: 'workOrder', id: 'w5', number: 'LSX-5' }],
          },
        },
      ],
    };
    await show();
    expect(
      await screen.findByText(/vẫn thiếu 60 cái, nên không lên thêm lệnh/u),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'LSX-5' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Lập lệnh sản xuất' }),
    ).toBeNull();
  });

  it('says there is enough, or the paper the rest comes on, and asks no more', async () => {
    const make = line({ step: 'make', ready: 0, take: 0 });
    next = {
      step: 'lines',
      makes: true,
      lines: [make],
      materials: [{ ...metal, short: 0, unserved: 0, missing: 0 }],
    };
    const { unmount } = await show();
    expect(
      await screen.findByText('Đủ nguyên liệu trong kho, lập lệnh được.'),
    ).toBeInTheDocument();
    unmount();
    next = {
      ...next,
      materials: [
        {
          ...metal,
          missing: 0,
          papers: [
            {
              type: 'materialRequest',
              id: 'r1',
              number: 'YCVT-1',
              date: null,
              status: 'draft',
              qty: 74,
              late: 0,
            },
          ],
        },
      ],
    };
    await show();
    expect(await screen.findByText('YCVT-1')).toHaveAttribute(
      'href',
      '/purchasing/material-requests/r1',
    );
    expect(screen.queryByRole('button', { name: /Đề xuất mua/u })).toBeNull();
  });

  it('never says "đủ" of what is still on its way: how much is there, which purchase, how late', async () => {
    const paper = {
      type: 'purchaseOrder',
      id: 'p1',
      number: 'DMH-7',
      date: '2026-12-30',
      status: null,
      qty: 40,
      late: 2,
    } as const;
    next = {
      step: 'lines',
      makes: true,
      lines: [line({ step: 'make', itemName: 'Mặt bích', uncovered: 100 })],
      materials: [
        { ...metal, onHand: 128, short: 6, missing: 0, papers: [paper] },
      ],
    };
    const { unmount } = await show();
    expect(await screen.findByText('Chờ hàng về')).toBeInTheDocument();
    const frame = document.querySelector('[data-slot="dtv-materials-short"]');
    expect(frame?.textContent).toContain(
      'Dao phay: cần 134 cái, kho có 128, thiếu 6. Đang về 40 theo DMH-7, hẹn 30/12/2026, trễ 2 ngày. Không cần mua thêm, nhận hàng về là làm được.',
    );
    expect(frame?.textContent).not.toMatch(/đủ/iu);
    // Whoever writes the slip takes the goods in; the number opens the purchase.
    expect(await screen.findByText('Nhập kho')).toHaveAttribute(
      'href',
      '/stock/goods-receipts/new?source=purchaseOrder%3Ap1',
    );
    expect(screen.getByText('DMH-7')).toHaveAttribute(
      'href',
      '/purchasing/purchase-orders/p1',
    );
    unmount();
    may = false;
    await show();
    expect(await screen.findByText('Mở đơn mua')).toHaveAttribute(
      'href',
      '/purchasing/purchase-orders/p1',
    );
  });

  it('of stock that is there never says it is missing: who else needs it, and more can be bought', async () => {
    const rival = {
      type: 'salesOrder',
      id: 'o9',
      number: 'DBH-23',
      need: 300,
      earlier: true,
    } as const;
    next = {
      step: 'lines',
      makes: true,
      lines: [line({ step: 'make', itemName: 'Mặt bích', uncovered: 100 })],
      materials: [
        {
          ...metal,
          itemName: 'Thép',
          uom: 'Kg',
          need: 184.8,
          onHand: 284.8,
          short: 0,
          unserved: 184.8,
          missing: 115.2,
          rivals: [rival],
        },
      ],
    };
    await show();
    expect(
      await screen.findByText(
        'Thép: kho có 284,8 kg, đủ để xuất. DBH-23 hẹn trước cũng cần 300: xuất ở đây thì phiếu đó phải chờ hàng về.',
      ),
    ).toBeInTheDocument();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await userEvent.setup().click(
      await screen.findByRole('button', {
        name: 'Đề xuất mua thêm 115,2 kg',
      }),
    );
    await screen.findByText('/purchasing/material-requests/r1');
    expect(sent.map((call) => call.json)).toEqual([
      { kind: 'materials', lines: ['l1'] },
    ]);
  });

  it('says when the work cannot be done by its day', () => {
    const words = (key: string, values?: Record<string, unknown>): string =>
      `${key} ${JSON.stringify(values)}`;
    const [said] = sentencesOf(
      line({
        step: 'making',
        missing: 0,
        work: {
          confirmed: true,
          done: 1,
          operations: 2,
          late: { due: '2026-12-31', days: 166, delivery: true },
        },
      }),
      words,
      String,
      String,
    ).slice(-1);
    expect(said).toContain('dtvOrder.next.late ');
    expect(said).toContain('166');
    expect(missingWords({ ...metal, held: 5 }, words, String)).toContain(
      'dtvOrder.short.held',
    );
  });

  it('names who does the step to a person who may not', async () => {
    may = false;
    await show();
    expect(
      await screen.findByText('Bộ phận Mua hàng làm bước này'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Xuất trước 807 kg')).toBeNull();
  });

  it('says what is owed only when the server does', async () => {
    may = false;
    next = { step: 'collect', makes: false, lines: [], materials: [] };
    await show();
    expect(
      await screen.findByText('Đã giao đủ. Khách chưa trả hết tiền.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bộ phận Kế toán làm bước này'),
    ).toBeInTheDocument();
  });

  it('puts the lines of one button together, and two papers on two', () => {
    const paper = (id: string) =>
      ({
        type: 'workOrder',
        id,
        number: id,
        date: null,
        status: null,
        qty: 1,
        late: 0,
      }) as const;
    expect(
      groupsOf([
        all,
        line({ step: 'service' }),
        line({ step: 'making', paper: paper('w1') }),
        line({ step: 'making', paper: paper('w2') }),
        line({}),
        line({}),
      ]).map((group) => [group.action, group.lines.length]),
    ).toEqual([
      ['ship', 2],
      ['openWork', 1],
      ['openWork', 1],
      ['buy', 2],
    ]);
  });

  it('asks a slip for all that is left, or for what is there', () => {
    expect(shipPath('o1')).toBe(
      '/stock/goods-issues/new?source=salesOrder%3Ao1',
    );
    expect(
      new URLSearchParams(
        shipPath('o1', [line({}), line({ lineId: 'l2', take: 0 })]).split(
          '?',
        )[1],
      ).get('take'),
    ).toBe('l1:807');
  });

  it('names the state of the order by its worst line', () => {
    const state = (...lines: NextLine[]) =>
      stateOf({ step: 'lines', makes: true, lines, materials: [] });
    expect(state(all)).toBe('ship');
    expect(state(all, line({ step: 'buying' }))).toBe('buying');
    expect(state(line({ step: 'buying' }), line({ step: 'making' }))).toBe(
      'making',
    );
    expect(state(line({ step: 'making' }), line({}))).toBe('short');
    expect(
      stateOf({ step: 'done', makes: false, lines: [], materials: [] }),
    ).toBeUndefined();
  });
});

describe('a new box of work orders', () => {
  it('ticks what is missing, by that quantity, and nothing that is not', () => {
    const at = (lineId: string, uncovered: number, bought = false) => ({
      lineId,
      uncovered,
      bought,
    });
    expect(
      missingLines(
        [at('a', 24), at('b', 0), at('c', 9, true), at('d', 50), at('e', 5)],
        new Map([
          ['a', 60],
          ['b', 10],
          ['c', 10],
          // No more than the box still offers.
          ['d', 30],
        ]),
      ),
    ).toEqual({ a: '24', d: '30' });
  });
});

describe('goods out and their slip', () => {
  const step = (key: string, link?: ViewStep['link']): ViewStep => ({
    key,
    icon: null,
    label: key,
    title: key,
    percent: 40,
    tone: 'part',
    link,
  });
  const column = (key: string): DocLineColumn => ({
    key,
    header: key,
    role: 'text',
  });

  it('are one box, with the slips the core counts on that of the invoice', () => {
    expect(
      oneIssueStep(
        [
          step('delivery', { text: 'x' }),
          step('invoice', { text: '2 phiếu', to: '?detailTab=links' }),
          step('money'),
        ],
        'Xuất kho',
      ).map(({ key, label, link }) => [key, label, link?.text]),
    ).toEqual([
      ['delivery', 'Xuất kho', '2 phiếu'],
      ['money', 'money', undefined],
    ]);
  });

  it('are one column, that of the slip where a service has no goods', () => {
    const columns = ['item', 'delivered', 'invoiced'].map(column);
    const keys = (services: boolean) =>
      oneIssueColumn(columns, services).map(({ key }) => key);
    expect(keys(false)).toEqual(['item', 'delivered']);
    expect(keys(true)).toEqual(['item', 'invoiced']);
  });

  it('and the buttons of an order say what they do', () => {
    const words = plainWords(viVN, 'vi-VN');
    expect(words.sales.screens.order.deliveredColumn).toBe('Đã xuất kho');
    expect(words.shortForms.view.advanceReceipt).toBe('Thu tiền cọc');
    expect(words.manufacturingScreens.fromOrder.workOrder.title).toBe(
      'Lập lệnh sản xuất',
    );
  });
});
