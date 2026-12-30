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
  shipPath,
  stateOf,
  type NextLine,
  type OrderNext,
} from '../../client/project/dtvina/order/model.js';
import { OrderNextSteps } from '../../client/project/dtvina/order/next-steps.js';
import {
  oneIssueColumn,
  oneIssueStep,
} from '../../client/project/dtvina/order/one-issue.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const line = (values: Partial<NextLine>): NextLine => ({
  lineId: 'l1',
  itemName: 'Thép SKD11',
  uom: 'Kg',
  step: 'buy',
  left: 3636,
  onHand: 807,
  held: 0,
  missing: 2829,
  uncovered: 2829,
  take: 807,
  ready: 807,
  covered: 0,
  paper: null,
  morePapers: 0,
  work: null,
  elsewhere: null,
  ...values,
});
const all = line({ step: 'ship', missing: 0, uncovered: 0 });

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
  next = { step: 'lines', makes: false, lines: [line({})] };
  may = true;
  sent.length = 0;
});

describe('what an order waits for', () => {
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
    next = { step: 'collect', makes: false, lines: [] };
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
      ({ type: 'workOrder', id, number: id, date: null }) as const;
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
      stateOf({ step: 'lines', makes: true, lines });
    expect(state(all)).toBe('ship');
    expect(state(all, line({ step: 'buying' }))).toBe('buying');
    expect(state(line({ step: 'buying' }), line({ step: 'making' }))).toBe(
      'making',
    );
    expect(state(line({ step: 'making' }), line({}))).toBe('short');
    expect(stateOf({ step: 'done', makes: true, lines: [] })).toBeUndefined();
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
