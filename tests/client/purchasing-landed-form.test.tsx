// The landed cost voucher form (mock `phan-bo-chi-phi-nhap`): the charges typed, the preview asked from the server, the split
// by quantity locked while the units cannot be added, and the screen of a person who may not see prices or pay.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { LandedForm } from '../../client/pages/purchasing/landed/form.js';
import {
  draftOfLanded,
  type Preview,
} from '../../client/pages/purchasing/landed/model.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const item = (name: string, total: number | undefined) => ({
  receiptType: 'purchaseReceipt',
  receiptId: 'r1',
  receiptNumber: 'PNH-1',
  receiptItemId: name,
  itemCode: name,
  itemName: name,
  warehouse: 'w1',
  batchNo: null,
  uom: null,
  lineQty: 95,
  stockUom: null,
  receivedQty: 95,
  remainingQty: 95,
  ...(total === undefined
    ? {}
    : {
        amountBefore: 28025000,
        total,
        toStock: total,
        toIssued: 0,
        rateBefore: 295000,
        rateAfter: 306800,
      }),
});
const answer = (over: Partial<Preview> = {}, priced = true): Preview => ({
  totalCharges: 1121000,
  totals: priced
    ? { goodsBefore: 28025000, goodsAfter: 29146000, toStock: 1121000, toIssued: 0 }
    : null,
  items: [item('Thep D16', priced ? 1121000 : undefined)] as never,
  journal: null,
  reminders: [],
  cashOver: 0,
  problems: [],
  canConfirm: true,
  ...over,
});

let preview: Preview;
let paySources: unknown[];
const api = vi.fn(({ method, path }: ApiCall) => {
  if (method === 'POST' && path === 'purchasing/landedCosts/preview')
    return { data: preview };
  if (path === 'purchasing/landedCosts/paySources')
    return { data: { rows: paySources } };
  if (path === 'purchasing/formSettings')
    return { data: { settings: {}, company: { defaultCurrency: 'VND' } } };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

function start(): CatalogDraft {
  const base = draftOfLanded(undefined, [
    {
      receiptType: 'purchaseReceipt',
      receiptId: 'r1',
      number: 'PNH-1',
      date: '2026-12-18',
      supplierName: 'Thép Hòa',
      isImport: false,
    },
  ]);
  return {
    ...base,
    lines: {
      ...base.lines,
      charges: [
        {
          key: 'c1',
          values: {
            chargeType: 'transport',
            sourceKind: 'manual',
            paymentSource: '',
            supplier: 's1',
            amount: '1121000',
          },
        },
      ],
    },
  };
}

function Harness(): ReactElement {
  const [draft, setDraft] = useState(start());
  return (
    <LandedForm
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
    />
  );
}

const show = () =>
  renderWithApp(<Harness />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: (app) =>
      app.container.singleton(
        authorizationClientToken,
        (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
      ),
  });

describe('the landed cost voucher form', () => {
  beforeEach(() => {
    api.mockClear();
    preview = answer();
    paySources = [{ id: 'cash', name: 'Cash', currency: 'VND' }];
  });

  it('asks the server for the figures of the typed charges and shows the new price', async () => {
    await show();
    expect(await screen.findByText(/^306[.,]800$/)).toBeInTheDocument();
    const asked = api.mock.calls.find(
      ([call]) => call.path === 'purchasing/landedCosts/preview',
    );
    expect(asked).toBeDefined();
  });

  it('offers the split by quantity while the units can be added', async () => {
    await show();
    await screen.findByText(/^306[.,]800$/);
    expect(
      screen.getByRole('button', {
        name: enUS.purchasingLanded.distribute.qty,
      }),
    ).not.toBeDisabled();
    expect(
      document.querySelector('[data-slot="landed-qty-locked"]'),
    ).toBeNull();
  });

  it('locks the split by quantity, with the reason, when the units cannot be added', async () => {
    preview = answer({ qtyBlocked: 'bao, kg' });
    await show();
    const lock = await waitFor(() => {
      const found = document.querySelector('[data-slot="landed-qty-locked"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(lock).toHaveTextContent('bao, kg');
    expect(
      screen.getByRole('button', { name: enUS.purchasingLanded.distribute.qty }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', {
        name: enUS.purchasingLanded.distribute.amount,
      }),
    ).not.toBeDisabled();
  });

  it('shows no price, share or total to a person who may not see prices', async () => {
    preview = answer({}, false);
    await show();
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) => call.path === 'purchasing/landedCosts/preview',
        ),
      ).toBe(true),
    );
    await screen.findByText('Thep D16');
    expect(screen.queryByText(/306[.,]800/)).toBeNull();
    expect(screen.queryByText(/1[.,]121[.,]000/)).toBeNull();
    expect(
      screen.queryByText(enUS.purchasingLanded.result.after),
    ).toBeNull();
  });

  it('lets a person who may not pay choose only "not paid yet"', async () => {
    paySources = [];
    await show();
    await screen.findByText(/^306[.,]800$/);
    const row = document.querySelector('[data-slot="landed-charges"]');
    const scope = row ? within(row as HTMLElement) : screen;
    const boxes = scope.getAllByRole('combobox');
    await userEvent.click(boxes[boxes.length - 1]);
    const options = await screen.findAllByRole('option');
    expect(options.map((one) => one.textContent)).toEqual([
      enUS.purchasingLanded.charges.owed,
    ]);
  });
});
