// "In price lists" of the item's drawer (docs/design/catalogs.md, "Ngăn bản ghi"), against a faked count.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RecordPageBundle } from '../../client/components/record-page/model.js';
import enUS from '../../client/locales/en-US.js';
import { useItemSummary } from '../../client/pages/catalogs/item-summary.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const place = catalogModule('stock')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'item')!;
const bundle = { record: { id: 'i1' } } as unknown as RecordPageBundle;

let refused = false;
const api = vi.fn((call: ApiCall) => {
  if (!call.path.startsWith('documents/priceList/records'))
    return new Response(null, { status: 404 });
  if (refused) return new Response(null, { status: 403 });
  return { data: { items: [], hasMore: false, total: 3 } };
});

function Summary(): ReactElement {
  const items = useItemSummary(bundle, place);
  return (
    <output data-testid='summary'>
      {items.map((item) => (
        <span key={item.label}>
          {item.label}: {item.value}
        </span>
      ))}
    </output>
  );
}

const render = () =>
  renderWithApp(
    <RouteTreeProvider routes={[]}>
      <Summary />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
    },
  );

beforeEach(() => {
  refused = false;
  api.mockClear();
});

describe('the item summary', () => {
  it('counts the price lists that hold the item', async () => {
    await render();
    await waitFor(() =>
      expect(screen.getByTestId('summary').textContent).toBe(
        `${enUS.catalogs.summary.priceLists}: 3 price lists`,
      ),
    );
    expect(decodeURIComponent(JSON.stringify(api.mock.calls))).toContain(
      'items.item',
    );
  });

  it('shows nothing to a viewer who may not read price lists', async () => {
    refused = true;
    await render();
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(screen.getByTestId('summary').textContent).toBe('');
  });
});
