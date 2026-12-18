// A return to a supplier (client/pages/purchasing/return): it comes filled with what can still go back, asks a reason,
// saves each row with the row it takes back, and shows the server's refusal at the top with the quantity it offers.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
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
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ReturnCreatePage } from '../../client/pages/purchasing/return/create.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string) => ({
  name,
  type: 'string',
  title: `testColumns.${name}`,
  common: true,
  filterable: false,
  searchable: false,
});

const receiptType = {
  key: 'purchaseReceipt',
  kind: 'document',
  title: 'purchasingScreens.receipt.title',
  subsystem: 'purchasing',
  statuses: ['draft', 'approved', 'cancelled'],
  fields: ['supplier', 'postingDate', 'isReturn', 'returnAgainst'].map(field),
  lines: [
    {
      key: 'items',
      title: 'purchasingScreens.lines',
      fields: ['itemCode', 'qty', 'uom', 'returnReason'].map(field),
    },
  ],
};

const source = {
  type: 'purchaseReceipt',
  id: 'r1',
  number: 'PNH-1',
  billNo: null,
  supplier: 's1',
  supplierName: 'Hoa Phat',
  orders: [],
  currency: 'VND',
  paid: false,
  canReturn: true,
  reason: null,
  invoices: [],
  draftInvoices: [],
  owed: 100000,
  canCreate: true,
  lines: [
    {
      sourceLineId: 'l1',
      itemCode: 'i1',
      itemName: 'Cement',
      uom: 'u1',
      uomName: 'bag',
      warehouseName: 'Main',
      received: 100,
      returnable: 60,
      onHand: 100,
      orderShort: null,
    },
  ],
};

const api = vi.fn(({ method, path, json }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        roles: [],
        pages: [],
        resources: [],
      } as unknown as AuthorizationSnapshot,
    };
  if (method === 'GET' && path === 'documents/purchaseReceipt')
    return { data: receiptType };
  if (method === 'GET' && path.startsWith('purchasing/returns/source'))
    return { data: source };
  if (method === 'POST' && path === 'purchasing/returns/preview') {
    const qty = Number(
      (json as { lines: { qty: number }[] }).lines[0]?.qty ?? 0,
    );
    return {
      data: {
        count: 1,
        lines: [],
        error:
          qty > 60
            ? {
                reason: 'PURCHASING_RETURN_OVER',
                field: 'lines.items.0.qty',
                metadata: {
                  item: 'Cement',
                  qty: 60,
                  unit: 'bag',
                  received: 100,
                  onHand: 100,
                },
              }
            : null,
      },
    };
  }
  if (method === 'POST' && path === 'documents/purchaseReceipt/records')
    return { data: { id: 'b1', number: 'PNH-2' } };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    [
      'supplier',
      'postingDate',
      'isReturn',
      'returnAgainst',
      'itemCode',
      'qty',
      'uom',
      'returnReason',
    ].map((name) => [name, name]),
  ),
};

const show = () =>
  renderWithApp(
    <AuthenticationProvider>
      <Routes>
        <Route path='/purchasing/returns/new' element={<ReturnCreatePage />} />
        <Route path='*' element={null} />
      </Routes>
    </AuthenticationProvider>,
    {
      route: '/purchasing/returns/new?returnType=purchaseReceipt&returnOf=r1',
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

const quantity = () =>
  screen.findAllByRole('textbox', { name: /Cement/u }).then((all) => all[0]!);

describe('Return to a supplier', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('saves a draft that names the row it takes back', async () => {
    const user = userEvent.setup();
    show();
    const qty = await quantity();
    await user.type(qty, '5');
    await user.tab();
    await user.type(
      (await screen.findAllByRole('combobox', { name: /Cement/u }))[0]!,
      'Damaged',
    );
    await user.click(
      (await screen.findAllByRole('button', { name: /Save draft/u }))[0]!,
    );
    await waitFor(() => {
      const posted = api.mock.calls.find(
        ([call]) =>
          call.method === 'POST' &&
          call.path === 'documents/purchaseReceipt/records',
      );
      expect(posted?.[0].json).toMatchObject({
        values: { isReturn: true, returnAgainst: 'r1' },
        lines: {
          items: [
            {
              values: {
                returnAgainstItem: 'l1',
                qty: 5,
                returnReason: 'Damaged',
              },
            },
          ],
        },
      });
    });
  });

  it('offers what can still go back when too much is typed', async () => {
    const user = userEvent.setup();
    show();
    const qty = await quantity();
    await user.type(qty, '70');
    await user.tab();
    const offer = await screen.findByRole('button', { name: /60 bag/u });
    await user.click(offer);
    await waitFor(() =>
      expect((qty as HTMLInputElement).value.replace(/\D/gu, '')).toBe('60'),
    );
  });
});
