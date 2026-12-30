/**
 * The screens of Phiếu nhập kho and Phiếu xuất kho (task 6b): opened from an order they hold what is still to come, the price
 * of the order is read and not typed, who may not see it sees none, and a refusal without a cell stands at the head.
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
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { createMenuEntries } from '../../client/lib/create-menu.js';
import { FeaturesContext } from '../../client/lib/features.js';
import viVN from '../../client/locales/vi-VN.js';
import { askedType } from '../../client/project/dtvina/asked-type.js';
import { registerSlipEntries } from '../../client/project/dtvina/create-menu.js';
import {
  IssueCreatePage,
  ReceiptCreatePage,
} from '../../client/project/dtvina/goods/create.js';
import {
  ISSUE_KIND,
  RECEIPT_KIND,
} from '../../client/project/dtvina/goods/kinds.js';
import {
  orderAsked,
  splitProblems,
} from '../../client/project/dtvina/goods/model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

const field = (
  type: string,
  name: string,
  more: Record<string, unknown> = {},
) => ({
  name,
  title: `dtvGoods.${type}.fields.${name}`,
  type: 'string',
  required: false,
  filterable: false,
  ...more,
});

/** As `GET /api/documents/<type>` describes it; without the cost group the server leaves the money out. */
const described = (
  kind: typeof RECEIPT_KIND,
  prices = true,
): DocumentTypeDescription => {
  const f = (name: string, more?: Record<string, unknown>) =>
    field(kind.key, name, more);
  const money = prices
    ? [
        f('rate', { type: 'decimal', min: 0 }),
        f('vatPercent', { type: 'decimal', min: 0, max: 100 }),
      ]
    : [];
  return {
    key: kind.key,
    kind: 'document',
    title: `dtvGoods.${kind.key}.title`,
    fields: [
      f('postingDate', { type: 'date', required: true }),
      f(kind.party, { type: 'catalog', catalog: kind.partyCatalog }),
      f(kind.orderId),
      f('warehouseId', { type: 'catalog', catalog: 'warehouse' }),
      ...(kind.out ? [f('address', { type: 'text' })] : []),
      f('remarks', { type: 'text' }),
      ...(prices ? [f('totalAmount', { type: 'decimal' })] : []),
    ],
    lines: [
      {
        key: 'items',
        title: `dtvGoods.${kind.key}.lines.items`,
        fields: [
          f('itemId', { type: 'catalog', catalog: 'item', required: true }),
          f('qty', { type: 'decimal', required: true }),
          ...money,
          f('warehouseId', { type: 'catalog', catalog: 'warehouse' }),
          f(kind.orderId),
          f(kind.orderLineId),
        ],
      },
    ],
    submitLabel: 'confirm',
  } as unknown as DocumentTypeDescription;
};

let prices = true;
let left = '6';
let refusal: { reason: string; field?: string; metadata?: object } | undefined;
const sent: ApiCall[] = [];

const api = (call: ApiCall): unknown => {
  const { path, method } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'documents/dtvGoodsReceipt')
    return { data: described(RECEIPT_KIND, prices) };
  if (path === 'documents/dtvGoodsIssue')
    return { data: described(ISSUE_KIND, prices) };
  if (path.endsWith('/draft'))
    return {
      data: {
        values: { warehouseId: 'w1' },
        lines: {
          items: left
            ? [
                {
                  values: {
                    itemId: 'i1',
                    qty: left,
                    warehouseId: 'w1',
                    ...(prices ? { rate: '1000', vatPercent: '10' } : {}),
                  },
                  source: { lineId: 'l1' },
                },
              ]
            : [],
        },
      },
    };
  if (path === 'dtv/goods/lineFacts')
    return { data: [{ uom: 'Cây', left: 6, onHand: 4 }] };
  if (/^documents\/(?:purchase|sales)Order\/records\/o1$/u.test(path))
    return {
      data: {
        id: 'o1',
        number: 'DM-01',
        supplierName: 'Thép Bắc',
        customerName: 'Cơ khí Nam',
      },
    };
  if (path === 'documents/item/records')
    return { data: { items: [{ id: 'i1', name: 'Thép tròn' }] } };
  if (path === 'documents/warehouse/records')
    return { data: { items: [{ id: 'w1', name: 'Kho chính' }] } };
  if (method === 'POST' && path.endsWith('/records')) {
    sent.push(call);
    if (refusal)
      return new Response(
        JSON.stringify({
          error: {
            code: 400,
            reason: refusal.reason,
            metadata: refusal.metadata ?? { difference: '12' },
            ...(refusal.field
              ? {
                  fieldViolations: [
                    { field: refusal.field, description: 'refused' },
                  ],
                }
              : {}),
          },
        }),
        { status: 400, headers: { 'content-type': 'application/json' } },
      );
    return { data: { id: 's1', number: 'PN-2026-00001' } };
  }
  return { data: [] };
};

const show = (kind: typeof RECEIPT_KIND, search: string) =>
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
          <Route
            path='/new'
            element={kind.out ? <IssueCreatePage /> : <ReceiptCreatePage />}
          />
          <Route path={`${kind.path}/s1`} element={<p>opened s1</p>} />
        </Routes>
      </FeaturesContext.Provider>
    </AuthenticationProvider>,
    {
      route: `/new${search}`,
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

const form = viVN.dtvGoods.form;
const quantity = () => screen.findByRole('textbox', { name: form.columns.qty });

beforeEach(() => {
  prices = true;
  left = '6';
  refusal = undefined;
  sent.length = 0;
});

describe('a slip of an order', () => {
  it('opens with what is still to come, its unit, and the price only to read', async () => {
    await show(RECEIPT_KIND, '?source=purchaseOrder:o1');
    expect(await quantity()).toHaveValue('6');
    expect(await screen.findByText('Cây')).toBeInTheDocument();
    expect(await screen.findByText('DM-01')).toBeInTheDocument();
    expect(await screen.findByText('Thép Bắc')).toBeInTheDocument();
    expect(screen.getByText('6.600 đ', { exact: false })).toBeInTheDocument();
    for (const name of [form.columns.rate, form.columns.vatPercent])
      expect(screen.queryByRole('textbox', { name })).toBeNull();
  });

  it('is sent with the order line each quantity is of', async () => {
    await show(RECEIPT_KIND, '?order=o1');
    const user = userEvent.setup();
    const qty = await quantity();
    await user.clear(qty);
    await user.type(qty, '2');
    await user.click(screen.getByRole('button', { name: /Lưu nháp/u }));
    expect(await screen.findByText('opened s1')).toBeInTheDocument();
    expect(sent[0]?.json).toMatchObject({
      values: { warehouseId: 'w1', purchaseOrderId: 'o1' },
      sources: [{ type: 'purchaseOrder', id: 'o1' }],
      lines: {
        items: [
          {
            values: { itemId: 'i1', qty: 2, purchaseOrderItemId: 'l1' },
            source: { type: 'purchaseOrder', id: 'o1', lineId: 'l1' },
          },
        ],
      },
    });
  });

  it('shows no price, no VAT and no total to who may not see them', async () => {
    prices = false;
    await show(RECEIPT_KIND, '?source=purchaseOrder:o1');
    expect(await quantity()).toHaveValue('6');
    for (const word of [form.columns.rate, form.columns.amount, form.vat])
      expect(screen.queryByText(word)).toBeNull();
    expect(screen.queryByText(/1\.000|6\.600/u)).toBeNull();
  });

  it('takes no more than the screen of the order asked it to', async () => {
    await show(ISSUE_KIND, '?source=salesOrder:o1&take=l1:4');
    expect(await quantity()).toHaveValue('4');
  });

  it('is empty when another slip has just taken what it was opened for', async () => {
    await show(ISSUE_KIND, '?source=salesOrder:o1&take=l9:4');
    expect(await screen.findByText(form.takenAlready)).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: form.columns.qty }),
    ).toBeNull();
  });

  it('says so when nothing is waiting', async () => {
    left = '';
    await show(RECEIPT_KIND, '?source=purchaseOrder:o1');
    expect(await screen.findByText(form.nothingLeft)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Lưu nháp/u })).toBeNull();
  });

  it('of goods going out says what the warehouse holds', async () => {
    await show(ISSUE_KIND, '?source=salesOrder:o1');
    expect(await quantity()).toHaveValue('6');
    // 4 in stock for 6 to go out.
    await waitFor(() =>
      expect(document.querySelector('[data-short-stock]')).toHaveAttribute(
        'data-lacks',
      ),
    );
  });
});

describe('a refusal', () => {
  it('that names a cell the slip does not have stands at the head of the form, in words', async () => {
    refusal = { reason: 'ACCOUNTING_DTV_NOT_ROUNDING', field: 'taxes' };
    await show(RECEIPT_KIND, '?source=purchaseOrder:o1');
    await quantity();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /Lưu nháp/u }));
    const said = await screen.findByText(
      /hủy và lập lại các phiếu trước của đơn này/u,
    );
    expect(said).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(
      /ACCOUNTING_|purchaseInvoice|\{\{/u,
    );
  });

  it('with no field at all is said too', async () => {
    refusal = { reason: 'ACCOUNTING_DTV_NOT_ROUNDING' };
    await show(RECEIPT_KIND, '?source=purchaseOrder:o1');
    await quantity();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /Lưu nháp/u }));
    expect(
      await screen.findByText(/hủy và lập lại các phiếu trước/u),
    ).toBeInTheDocument();
  });

  it.each([
    [
      ISSUE_KIND,
      'salesOrder',
      { left: 73.5 },
      'Dòng này được xuất tối đa 73,5.',
    ],
    [
      RECEIPT_KIND,
      'purchaseOrder',
      { left: 3 },
      'Dòng này được nhập tối đa 3.',
    ],
    // A refusal that does not tell how much is left.
    [ISSUE_KIND, 'salesOrder', {}, ''],
  ])(
    'of more than the order waits for says so, and how much may still move',
    async (kind, order, metadata, room) => {
      refusal = {
        reason: 'QUANTITY_EXCEEDED',
        field: 'lines.items.0.qty',
        metadata,
      };
      await show(kind, `?source=${order}:o1`);
      await quantity();
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: /Lưu nháp/u }));
      await waitFor(() =>
        expect(document.body.textContent).toContain(
          `Dòng 1, Số lượng: Vượt số còn lại của đơn.${room && ` ${room}`}`,
        ),
      );
      expect(document.body.textContent).not.toMatch(/chưa hợp lệ|tối đa \{/u);
      if (!room) expect(document.body.textContent).not.toContain('tối đa');
    },
  );

  it('keeps to its cell what the slip shows', () => {
    expect(
      splitProblems(RECEIPT_KIND, {
        'lines.items.0.qty': 'a',
        'lines.items.0.expenseAccount': 'b',
        supplierId: 'c',
        customerId: 'd',
      }),
    ).toEqual({
      shown: { 'lines.items.0.qty': 'a', supplierId: 'c' },
      homeless: ['b', 'd'],
    });
  });
});

describe('the way in from an order', () => {
  const offered = (order: Record<string, unknown>) =>
    createMenuEntries('salesOrder')
      .filter((entry) => entry.visible?.({ id: 'o1', ...order }) ?? true)
      .filter((entry) => ['deliveryNote', 'salesInvoice'].includes(entry.key));

  it('is on a sales order that is approved and has goods to go out, never the invoice', () => {
    registerSlipEntries();
    for (const [status, progressDelivered, shown] of [
      ['draft', 0, false],
      ['approved', 0, true],
      ['active', 60, true],
      ['active', 100, false],
      ['completed', 100, false],
      ['closed', 40, false],
      ['cancelled', 0, false],
    ] as const) {
      const entries = offered({ status, progressDelivered });
      expect([
        status,
        progressDelivered,
        entries.map((e) => e.creates),
      ]).toEqual([status, progressDelivered, shown ? ['dtvGoodsIssue'] : []]);
      if (shown)
        expect(entries[0].to?.({ id: 'o1' })).toBe(
          '/stock/goods-issues/new?source=salesOrder:o1',
        );
    }
  });

  it('asks for the right to make the slip where the core asks for its own paper', () => {
    expect(askedType(PROJECT_CEILING, 'purchaseReceipt', 'create')).toBe(
      'dtvGoodsReceipt',
    );
    expect(askedType(PROJECT_CEILING, 'deliveryNote', 'create')).toBe(
      'dtvGoodsIssue',
    );
    expect(askedType(PROJECT_CEILING, 'purchaseReceipt', 'view')).toBe('');
  });

  it('is read from either address the order screens write', () => {
    const asked = (search: string) =>
      orderAsked(RECEIPT_KIND, new URLSearchParams(search));
    expect(asked('source=purchaseOrder:o1')).toBe('o1');
    expect(asked('order=o1')).toBe('o1');
    expect(asked('source=salesOrder:o1')).toBe('');
    expect(asked('')).toBe('');
  });
});
