/** A new issue of material and new finished goods of a work order: the draft already there, the reason, or the form. */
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
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import {
  waitingWords,
  type Waiting,
} from '../../client/project/dtvina/order/model.js';
import { IssueDrafts } from '../../client/project/dtvina/work-order/drafts-note.js';
import { PaperNew } from '../../client/project/dtvina/work-order/paper-new.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const NEW = '/new?source=workOrder:o1';
let drafts: Record<string, unknown>[] = [];
let products: object[] = [];
let none = true;

const lacking = {
  itemId: 'm1',
  itemName: 'Dao phay',
  uom: 'Cái',
  need: 100,
  inShop: 60,
  missing: 40,
};
const api = ({ path }: { readonly path: string }): unknown => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (/^documents\/manufacture(?:Entry|Transfer)\/records/u.test(path))
    return { data: { items: drafts } };
  if (path === 'documents/workOrder/records/o1')
    return { data: { id: 'o1', status: 'active', lines: { products } } };
  if (path === 'dtv/workOrders/o1/next')
    return {
      data: {
        materials: [],
        late: null,
        issued: { none, goods: [{ productId: null, enough: 60, total: 100 }] },
        held: { qty: 100, uom: 'Cái', lacking: [lacking] },
      },
    };
  return { data: [] };
};
const show = (element: ReactElement, route = NEW) =>
  renderWithApp(
    <AuthenticationProvider>
      <FeaturesContext.Provider
        value={{
          status: 'ready',
          answer: { disabled: PROJECT_CEILING },
          reload: () => Promise.resolve(),
        }}
      >
        <Routes>
          <Route path='/new' element={element} />
          <Route
            path='/manufacturing/entries/d1'
            element={<p>bản nháp nhập</p>}
          />
          <Route
            path='/manufacturing/transfers/d1'
            element={<p>bản nháp xuất</p>}
          />
        </Routes>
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
const entry = (
  <PaperNew type='manufactureEntry'>
    <p>biểu mẫu</p>
  </PaperNew>
);
const transfer = (
  <PaperNew type='manufactureTransfer'>
    <p>biểu mẫu</p>
  </PaperNew>
);

beforeEach(() => {
  drafts = [];
  products = [];
  none = true;
});

describe('finished goods of a work order', () => {
  it('nothing was issued to: the reason stands in the place of the form', async () => {
    await show(entry);
    expect(
      await screen.findByText(
        'Dao phay: cần 100 cái, xưởng đang có 60, thiếu 40',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('biểu mẫu')).toBeNull();
  });

  it('with material for a part of it open the form, so that the part can come in', async () => {
    none = false;
    await show(entry);
    expect(await screen.findByText('biểu mẫu')).toBeInTheDocument();
  });

  it('open the draft already there, but not that of another good of the order', async () => {
    none = false;
    drafts = [{ id: 'd1', number: 'NTP-1' }];
    const { unmount } = await show(entry);
    expect(await screen.findByText('bản nháp nhập')).toBeInTheDocument();
    unmount();
    products = [{ id: 'p1' }, { id: 'p2' }];
    await show(entry);
    expect(await screen.findByText('biểu mẫu')).toBeInTheDocument();
  });
});

describe('an issue of material', () => {
  it('opens the draft already there, not one that gives material back', async () => {
    drafts = [
      { id: 'd9', number: 'XNL-9', isReturn: true },
      { id: 'd1', number: 'XNL-1', isReturn: false },
    ];
    const { unmount } = await show(transfer);
    expect(await screen.findByText('bản nháp xuất')).toBeInTheDocument();
    unmount();
    // An extra issue is another paper.
    await show(transfer, `${NEW}&kind=additional`);
    expect(await screen.findByText('biểu mẫu')).toBeInTheDocument();
  });

  it('left as a draft is named on the work order', async () => {
    drafts = [
      { id: 'd2', number: 'XNL-2' },
      { id: 'd1', number: 'XNL-1' },
    ];
    await show(<IssueDrafts orderId='o1' none />);
    for (const [number, id] of [
      ['XNL-2', 'd2'],
      ['XNL-1', 'd1'],
    ])
      expect(await screen.findByText(number)).toHaveAttribute(
        'href',
        `/manufacturing/transfers/${id}`,
      );
    // The newest is the one to go on with; the older is too many.
    expect(
      document.querySelector('[data-slot="dtv-issue-drafts"]')?.textContent,
    ).toBe(
      'Có 2 phiếu xuất nháp, chưa xác nhận nên xưởng chưa nhận nguyên liệu trong đó. Dùng phiếu mới nhất XNL-2. Phiếu thừa, mở ra xóa đi: XNL-1.',
    );
  });
});

describe('goods that came in', () => {
  const said = (row: Partial<Waiting>): string =>
    waitingWords(
      {
        type: 'workOrder',
        id: 'o1',
        number: 'LSX-12',
        what: 'materials',
        confirmed: true,
        lacks: [],
        ...row,
      },
      (key, values = {}) =>
        Object.entries(values).reduce(
          (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
          key
            .split('.')
            .reduce<unknown>(
              (at, part) => (at as Record<string, unknown>)[part],
              viVN,
            ) as string,
        ),
      String,
    );

  it('say who waited for them and what is still missing', () => {
    expect(
      said({ lacks: [{ itemName: 'dao phay', uom: 'Cái', qty: 6 }] }),
    ).toBe('LSX-12 vẫn thiếu 6 cái dao phay.');
    expect(said({})).toBe('LSX-12 đã đủ nguyên liệu, xuất cho xưởng được.');
    expect(said({ type: 'salesOrder', number: 'DBH-1', what: 'goods' })).toBe(
      'DBH-1 đã đủ hàng, xuất kho giao khách được.',
    );
  });
});
