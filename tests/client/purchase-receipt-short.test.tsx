// Phiếu nhận hàng of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o/mau-phieu-nhan): every field
// of a line is a column, "Số đạt" follows the delivery note until a person types or scans it, lot columns come only with a
// lot item, the reason is asked only of rejected goods, and Enter walks the lines.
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
import { useEffect, useState, type ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { FeaturesContext, type FeatureKey } from '../../client/lib/features.js';
import enUS from '../../client/locales/en-US.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import { ReceiptCreatePage } from '../../client/pages/purchasing/receipt/create.js';
import { ReceiptFields } from '../../client/pages/purchasing/receipt/fields.js';
import {
  fillAccepted,
  markScanned,
} from '../../client/pages/purchasing/receipt/receipt-short-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (
  name: string,
  type = 'string',
  extra: Record<string, unknown> = {},
) => ({
  name,
  type,
  title: `testColumns.${name}`,
  common: false,
  filterable: false,
  searchable: false,
  ...extra,
});

const lineNames = [
  field('itemCode', 'catalog', { catalog: 'item' }),
  field('itemName'),
  field('documentQty', 'decimal'),
  field('qty', 'decimal'),
  field('rejectedQty', 'decimal'),
  field('rejectedReason'),
  field('uom', 'catalog', { catalog: 'uom' }),
  field('conversionFactor', 'decimal'),
  field('stockUom'),
  field('warehouse', 'catalog', { catalog: 'warehouse' }),
  field('batchNo'),
  field('manufacturingDate', 'date'),
  field('expiryDate', 'date'),
  field('serialNo'),
  field('rate', 'decimal'),
  field('purchaseOrder'),
  field('purchaseOrderItem'),
];

const description = (
  fields: readonly ReturnType<typeof field>[] = lineNames,
): DocumentTypeDescription =>
  ({
    key: 'purchaseReceipt',
    kind: 'document',
    title: 'purchasingScreens.receipt.title',
    subsystem: 'purchasing',
    statuses: ['draft', 'approved'],
    fields: [
      field('supplier', 'catalog', { catalog: 'supplier' }),
      field('postingDate', 'date'),
      field('postingTime'),
      field('setPostingTime', 'boolean'),
      field('supplierDeliveryNote'),
      field('setWarehouse', 'catalog', { catalog: 'warehouse' }),
      field('currency'),
      field('conversionRate', 'decimal'),
    ],
    lines: [{ key: 'items', title: 'purchasingScreens.lines', fields }],
  }) as unknown as DocumentTypeDescription;

const OFF: readonly FeatureKey[] = [
  'fullEntry',
  'serialNumbers',
  'accounting',
  'assetStock',
  'qualityInspection',
];

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return {
      data: {
        roles: [],
        pages: [],
        resources: [],
      } as unknown as AuthorizationSnapshot,
    };
  // Item `lot` is kept by lot, every other item is not.
  if (path.startsWith('documents/item/records/'))
    return {
      data: {
        hasBatchNo: path.endsWith('/lot'),
        hasSerialNo: path.endsWith('/lot'),
      },
    };
  if (method === 'GET' && path === 'documents/purchaseReceipt')
    return { data: description() };
  if (method === 'GET' && path === 'documents/purchaseOrder/records/o1')
    return {
      data: {
        number: 'PO-1',
        supplierName: 'Hoà Phát',
        lines: {
          items: [
            { id: 'l1', qty: '200', receivedQty: '0', conversionFactor: '1' },
            { id: 'l2', qty: '100', receivedQty: '0', conversionFactor: '1' },
          ],
        },
      },
    };
  if (method === 'POST' && path === 'documents/purchaseReceipt/draft')
    return {
      data: {
        values: {
          supplier: 's1',
          currency: 'VND',
          conversionRate: '1',
          setWarehouse: 'w1',
        },
        lines: {
          items: ['l1', 'l2'].map((lineId) => ({
            values: {
              itemCode: lineId === 'l1' ? 'lot' : 'plain',
              itemName: lineId === 'l1' ? 'Sơn dầu' : 'Thùng thiếc',
              qty: lineId === 'l1' ? '200' : '100',
              conversionFactor: '1',
              purchaseOrder: 'o1',
              purchaseOrderItem: lineId,
            },
          })),
        },
      },
    };
  if (method === 'POST' && path === 'documents/purchaseReceipt/records')
    return { data: { id: 'r1', number: 'PNK-1' } };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const copy = {
  ...enUS,
  testColumns: Object.fromEntries(
    lineNames
      .map((item) => item.name)
      .concat(description().fields.map((item) => item.name))
      .map((name) => [name, name]),
  ),
};

const show = (element: ReactElement, route = '/receipts/new') =>
  renderWithApp(
    <FeaturesContext.Provider
      value={{
        status: 'ready',
        answer: { disabled: OFF },
        reload: () => Promise.resolve(),
      }}
    >
      <AuthenticationProvider>
        <Routes>
          <Route path='/receipts/new' element={element} />
        </Routes>
      </AuthenticationProvider>
    </FeaturesContext.Provider>,
    {
      route,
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

const drafts: { current?: CatalogDraft } = {};

function Harness({
  lines,
  type = description(),
  problems = {},
}: {
  readonly lines: readonly Record<string, string>[];
  readonly type?: DocumentTypeDescription;
  readonly problems?: Readonly<Record<string, string>>;
}): ReactElement {
  const [draft, setDraft] = useState<CatalogDraft>({
    values: { supplier: 's1', setWarehouse: 'w1', postingDate: '2026-12-22' },
    lines: {
      items: lines.map((values, at) => ({ key: `k${at}`, values })),
    },
  });
  useEffect(() => {
    drafts.current = draft;
  });
  return (
    <ReceiptFields
      description={type}
      draft={draft}
      onChange={setDraft}
      problems={problems}
      idPrefix='t'
      status='draft'
    />
  );
}

const headers = (): string[] =>
  screen.getAllByRole('columnheader').map((node) => node.textContent ?? '');

const values = (at: number): Record<string, string> =>
  drafts.current!.lines.items![at]!.values as Record<string, string>;

const box = (row: number, column: string): HTMLInputElement =>
  document.querySelector<HTMLInputElement>(
    `[data-doc-row="k${row}"] [data-doc-col="${column}"] input`,
  )!;

describe('Số đạt follows the delivery note until a person types it', () => {
  const line = (extra: Record<string, string>): Record<string, string> => ({
    itemCode: 'i',
    ...extra,
  });
  const change = (
    before: Record<string, string>,
    patch: Record<string, string>,
    isNew = true,
  ): string | undefined =>
    fillAccepted(before, { ...before, ...patch }, isNew).qty;

  it('takes the note less the rejected for an empty box', () => {
    expect(change(line({ documentQty: '2000' }), { rejectedQty: '20' })).toBe(
      '1980',
    );
    // Rejected first, the note after.
    expect(change(line({ rejectedQty: '20' }), { documentQty: '2000' })).toBe(
      '1980',
    );
  });

  it('fills an empty box from the note alone, never without a note', () => {
    expect(change(line({}), { documentQty: '2000' })).toBe('2000');
    expect(change(line({}), { rejectedQty: '20' })).toBeUndefined();
  });

  it('never goes below zero', () => {
    expect(change(line({ documentQty: '5' }), { rejectedQty: '9' })).toBe('0');
  });

  it('counts a quantity filled by the order as the machine’s', () => {
    expect(change(line({ qty: '200' }), { documentQty: '150' })).toBe('150');
  });

  it('works out again while the quantity is still the machine’s', () => {
    const filled = fillAccepted(
      line({ documentQty: '10' }),
      line({ documentQty: '10', rejectedQty: '1' }),
      false,
    );
    expect(change(filled, { documentQty: '20' }, false)).toBe('19');
  });

  it('never writes over a typed or scanned quantity', () => {
    expect(
      change(line({ qty: '7', qtyTyped: 'true', documentQty: '10' }), {
        rejectedQty: '1',
      }),
    ).toBe('7');
    const scanned = markScanned(
      [{ key: 'a', values: line({ qty: '1' }) }],
      [{ key: 'a', values: line({ qty: '2' }) }],
    );
    expect(scanned[0]!.values.qtyTyped).toBe('true');
    expect(change(scanned[0]!.values, { documentQty: '10' })).toBe('2');
  });

  it('keeps a saved draft’s quantity unless it is the note less the rejected', () => {
    const matching = line({ qty: '9', documentQty: '10', rejectedQty: '1' });
    expect(change(matching, { rejectedQty: '2' }, false)).toBe('8');
    const typed = line({ qty: '5', documentQty: '10', rejectedQty: '1' });
    expect(change(typed, { rejectedQty: '2' }, false)).toBe('5');
  });
});

describe('the short receipt form', () => {
  beforeEach(() => {
    api.mockClear();
  });

  it('shows the columns of the mock and no lot column without a lot item', async () => {
    // A line of its own warehouse with a refused quantity: both columns have something to say.
    await show(
      <Harness
        lines={[
          { itemCode: 'plain', qty: '1', rejectedQty: '1', warehouse: 'w2' },
        ]}
      />,
    );
    await screen.findAllByText('On delivery note');
    await waitFor(() =>
      expect(api.mock.calls.some(([call]) => call.path.includes('plain'))).toBe(
        true,
      ),
    );
    const shown = headers().join('|');
    for (const name of ['Unit', 'Rate', 'Own warehouse', 'Rejection reason'])
      expect(shown.toLowerCase()).toContain(name.toLowerCase());
    expect(shown).not.toContain('Batch');
    expect(shown).not.toContain('Expiry');
  });

  it('draws lot, both dates and no serial for a lot item, off on other lines', async () => {
    await show(
      <Harness
        lines={[
          { itemCode: 'lot', qty: '1' },
          { itemCode: 'plain', qty: '1' },
        ]}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector(
          '[data-doc-row="k0"] [data-doc-col="mfgDate"] button',
        ),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector(
        '[data-doc-row="k1"] [data-doc-col="expDate"] [data-slot="cell-off"]',
      ),
    ).not.toBeNull();
    // Serial numbers are switched off: nothing of them, though the item has them.
    expect(headers().join('|')).not.toMatch(/serial|quality|asset/iu);
  });

  it('asks the reason only of rejected goods and works out the accepted', async () => {
    const user = userEvent.setup();
    await show(<Harness lines={[{ itemCode: 'plain', documentQty: '10' }]} />);
    await screen.findAllByText('On delivery note');
    expect(box(0, 'reason')).toBeNull();
    await user.type(box(0, 'rejectedQty'), '2');
    await user.tab();
    await waitFor(() => expect(values(0).qty).toBe('8'));
    expect(box(0, 'reason')).not.toBeNull();
    // A quantity typed by the person stays.
    await user.clear(box(0, 'qty'));
    await user.type(box(0, 'qty'), '5');
    await user.clear(box(0, 'rejectedQty'));
    await user.type(box(0, 'rejectedQty'), '3');
    await user.tab();
    await waitFor(() => expect(values(0).rejectedQty).toBe('3'));
    expect(values(0).qty).toBe('5');
  });

  it('says the missing reason at its cell', async () => {
    await show(
      <Harness
        lines={[{ itemCode: 'plain', qty: '1', rejectedQty: '1' }]}
        problems={{ 'lines.items.0.rejectedReason': 'x' }}
      />,
    );
    await screen.findAllByText('On delivery note');
    expect(box(0, 'reason').getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByText('Say why the goods are rejected.'),
    ).toBeInTheDocument();
  });

  it('walks with Enter: accepted, rate, a new line, and no line after a blank one', async () => {
    const user = userEvent.setup();
    await show(<Harness lines={[{ itemCode: 'plain' }]} />);
    await screen.findAllByText('On delivery note');
    await user.type(box(0, 'qty'), '3{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(box(0, 'rate')));
    await user.type(box(0, 'rate'), '5{Enter}');
    await waitFor(() => expect(drafts.current!.lines.items).toHaveLength(2));
    // The figure typed just before Enter stays on its line.
    expect(drafts.current!.lines.items![0]!.values.rate).toBe('5');
    // The new line has no item: Enter on it adds nothing.
    const rates = (): HTMLInputElement[] =>
      Array.from(
        document.querySelectorAll<HTMLInputElement>(
          '[data-doc-col="rate"] input',
        ),
      );
    await user.type(rates()[1]!, '{Enter}');
    expect(drafts.current!.lines.items).toHaveLength(2);
    expect(screen.getByText('Enter for a new line')).toBeInTheDocument();
  });

  it('reads a line in the common warehouse as following it, and keeps it following', async () => {
    await show(
      <Harness
        lines={[
          { itemCode: 'plain', qty: '1', warehouse: 'w1' },
          { itemCode: 'plain', qty: '1', warehouse: 'w2' },
        ]}
      />,
    );
    await screen.findAllByText('On delivery note');
    expect(screen.getAllByText('Same as above')).toHaveLength(1);
    expect(
      screen.getByText('Receiving warehouse (all lines)'),
    ).toBeInTheDocument();
  });

  it('has no price columns for a person who may not see prices', async () => {
    await show(
      <Harness
        lines={[{ itemCode: 'plain' }]}
        type={description(lineNames.filter((item) => item.name !== 'rate'))}
      />,
    );
    await screen.findAllByText('On delivery note');
    expect(headers().join('|')).not.toMatch(/Rate|Amount/u);
  });

  it('receives from an order: remaining, covered lines, Enter down "Số đạt", and every cell saved', async () => {
    const user = userEvent.setup();
    await show(<ReceiptCreatePage />, '/receipts/new?order=o1');
    await screen.findByText('Sơn dầu');
    expect(await screen.findByText('2 / 2 lines')).toBeInTheDocument();
    const shown = headers().join('|');
    expect(shown).not.toMatch(/Rate|Amount/u);
    expect(screen.queryByText('Enter for a new line')).toBeNull();
    const cells = (column: string) =>
      Array.from(
        document.querySelectorAll<HTMLInputElement>(
          `[data-doc-col="${column}"] input`,
        ),
      );
    // The cursor opens on the first "Số đạt".
    await waitFor(() => expect(document.activeElement).toBe(cells('qty')[0]));
    await user.clear(cells('qty')[0]!);
    await user.type(cells('qty')[0]!, '180{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(cells('qty')[1]));
    await user.type(cells('documentQty')[0]!, '200');
    await user.type(cells('rejectedQty')[0]!, '5');
    await waitFor(() => expect(cells('reason').length).toBeGreaterThan(0));
    await user.type(cells('reason')[0]!, 'Ướt');
    await waitFor(() =>
      expect(screen.getByText('1 / 2 lines')).toBeInTheDocument(),
    );
    await user.type(cells('batch')[0]!, 'LO-1');
    await user.click(screen.getByRole('button', { name: /Save draft/u }));
    await waitFor(() => {
      const posted = api.mock.calls.find(
        ([call]) =>
          call.method === 'POST' &&
          call.path === 'documents/purchaseReceipt/records',
      );
      const json = posted?.[0].json as {
        lines: { items: { values: Record<string, unknown> }[] };
      };
      // The typed accepted quantity stays, though the note and the rejected came after.
      expect(json.lines.items[0]!.values).toMatchObject({
        qty: 180,
        documentQty: 200,
        rejectedQty: 5,
        rejectedReason: 'Ướt',
        batchNo: 'LO-1',
      });
      expect(json.lines.items[0]!.values).not.toHaveProperty('qtyTyped');
      expect(json.lines.items[0]!.values).not.toHaveProperty('qtyAuto');
    });
  });
});
