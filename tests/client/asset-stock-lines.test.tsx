// K57d: the stock material table of a repair and a capitalization (`StockLines`): the unit has its own column next to the quantity, the
// phone card of a read line says the warehouse and "2 cái × 120.000" as two pieces (no dot between them), and a draft keeps the add row.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StockLines } from '../../client/pages/accounting/assets/stock-lines.js';
import viVN from '../../client/locales/vi-VN.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const description = {
  key: 'assetRepair',
  fields: [],
  lines: [
    {
      key: 'stockItems',
      title: 'x',
      fields: [
        { name: 'itemCode', title: 'accounting.assetRepair.fields.stockItemCode', type: 'link' },
        { name: 'warehouse', title: 'accounting.assetRepair.fields.warehouse', type: 'link' },
      ],
    },
  ],
};

const draft = {
  values: {},
  lines: {
    stockItems: [
      {
        key: 'r1',
        values: {
          itemCode: 'i1',
          warehouse: 'w1',
          consumedQuantity: '2',
          valuationRate: '120000',
          totalValue: '240000',
          itemName: 'Vòng bi 6204',
        },
      },
    ],
  },
};

const answer = answerApi((request) => {
  const url = new URL(request.url);
  const json = (data: unknown) =>
    new Response(JSON.stringify({ data }), {
      headers: { 'content-type': 'application/json' },
    });
  if (url.pathname.endsWith('/documents/warehouse/records'))
    return json({ items: [{ id: 'w1', name: 'Kho vật tư chính' }] });
  if (url.pathname.endsWith('/documents/uom/records'))
    return json({ items: [{ id: 'u1', name: 'cái' }] });
  if (url.pathname.endsWith('/documents/item/records/i1'))
    return json({ id: 'i1', name: 'Vòng bi 6204', uom: 'u1' });
  return new Response(null, { status: 404 });
});

const options = {
  route: '/',
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: viVN },
  fetch: answer,
  services: authorizationServices,
};

describe('the stock lines of a repair', () => {
  it('reads with the unit in its own column after the quantity and the total of the values', async () => {
    await renderWithApp(
      <StockLines
        kind='repair'
        description={description as never}
        draft={draft as never}
        problems={{}}
        idPrefix='t'
        editing={false}
      />,
      options,
    );
    const heads = (await screen.findAllByRole('columnheader')).map((node) =>
      node.textContent?.trim(),
    );
    const at = (name: string) => heads.indexOf(name);
    expect(at('ĐVT')).toBe(at('Số lượng') + 1);
    expect(heads).toContain('Giá trị');
    expect(within(document.body).getAllByText(/240[.,]000/u).length).toBeGreaterThan(0);
  });

  it('keeps the add row of a draft, and shows nothing for a read repair without material', async () => {
    const { unmount } = await renderWithApp(
      <StockLines
        kind='repair'
        description={description as never}
        draft={{ values: {}, lines: {} } as never}
        problems={{}}
        idPrefix='t'
        editing
      />,
      options,
    );
    expect(await screen.findByText('Thêm vật tư')).toBeInTheDocument();
    unmount();
    const { container } = await renderWithApp(
      <StockLines
        kind='repair'
        description={description as never}
        draft={{ values: {}, lines: {} } as never}
        problems={{}}
        idPrefix='t2'
        editing={false}
      />,
      options,
    );
    expect(container.querySelector('[data-slot="asset-stock-lines"]')).toBeNull();
  });
});
