// qt-mold re-check, item 14: the record page draws an item's summary in its side column from 48rem and in a fold under the
// body when narrower, so the stock box is mounted again when the width crosses that line. What was switched on in it must stay.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { RecordPageBundle } from '../../client/components/record-page/model.js';
import enUS from '../../client/locales/en-US.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { useItemStockSummary } from '../../client/pages/stock/item-summary.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const place = catalogModule('stock')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'item')!;
const bundle = {
  record: { id: 'i1', active: true },
  permissions: { update: true },
} as unknown as RecordPageBundle;

const panel = {
  itemCode: 'MH1',
  name: 'Sơn',
  itemNumber: null,
  groupName: null,
  uomName: null,
  isStockItem: true,
  hasBatchNo: false,
  hasSerialNo: false,
  nextBatch: null,
  nextSerial: null,
  hasExpiryDate: false,
  shelfLifeInDays: null,
  valuationMethod: null,
  effectiveMethod: 'fifo',
  endOfLife: null,
  valuationRate: null,
  defaultWarehouse: null,
  ledgerRows: 0,
  company: {
    framework: 'tt133',
    inventoryMethod: 'perpetual',
    valuationMethod: 'fifo',
    itemWiseAccounts: false,
  },
  kind: 'material',
  allowedMethods: ['fifo'],
  stockAccount: null,
  totalQty: 0,
  totalValue: 0,
  balances: [],
  factors: [],
};

const api = vi.fn((call: ApiCall) => {
  if (call.path.includes('/panel')) return { data: panel };
  return new Response(null, { status: 404 });
});

/** The page: the hook sits above, the items are drawn in the column (wide) or in the fold (narrow) and nowhere else. */
function Page(): ReactElement {
  const items = useItemStockSummary(bundle, place);
  const [wide, setWide] = useState(true);
  const drawn = items.map((item) => (
    <section key={item.label}>{item.value}</section>
  ));
  return (
    <div>
      <button type='button' onClick={() => setWide((was) => !was)}>
        width
      </button>
      {wide ? (
        <aside data-testid='column'>{drawn}</aside>
      ) : (
        <details open data-testid='fold'>
          {drawn}
        </details>
      )}
    </div>
  );
}

describe('the stock box of an item', () => {
  it('keeps what was switched on when the page moves its summary to another element', async () => {
    await renderWithApp(
      <RouteTreeProvider routes={[]}>
        <Page />
      </RouteTreeProvider>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(api),
      },
    );
    const label = enUS.stockUi.item.hasBatchNo;
    const batch = async () => screen.findByRole('switch', { name: label });
    const first = await batch();
    expect(first.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(first);
    await waitFor(() =>
      expect(first.getAttribute('aria-checked')).toBe('true'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'width' }));
    await waitFor(() => expect(screen.getByTestId('fold')).toBeTruthy());
    const second = await batch();
    expect(second).not.toBe(first);
    expect(second.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'width' }));
    await waitFor(() => expect(screen.getByTestId('column')).toBeTruthy());
    expect((await batch()).getAttribute('aria-checked')).toBe('true');
  });
});
