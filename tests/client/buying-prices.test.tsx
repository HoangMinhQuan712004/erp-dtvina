// The buying price a purchase line fills itself with (`useBuyingPrices`): filled when the item is chosen, read again
// for another unit, never written over a price typed by hand or taken from another document.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { useBuyingPrices } from '../../client/pages/purchasing/use-buying-prices.js';

const prices: Record<string, { rate: number; listed: boolean }> = {
  'paint:kg': { rate: 68000, listed: true },
  'paint:can': { rate: 1250000, listed: false },
  'lid:pc': { rate: 420, listed: true },
};

const api = vi.fn((call: ApiCall) => {
  if (call.path !== 'purchasing/linePrices')
    return new Response(null, { status: 404 });
  const asked = String(call.query?.lines).split(',');
  return {
    data: Object.fromEntries(
      asked.flatMap((pair) =>
        prices[pair] ? [[pair, prices[pair]]] : [],
      ),
    ),
  };
});

function Lines(): ReactElement {
  const [rows, setRows] = useState<readonly LineDraft[]>([
    { key: 'a', values: { itemCode: 'paint', uom: 'kg' } },
    { key: 'b', values: { itemCode: 'lid', uom: 'pc', rate: '500' } },
    {
      key: 'c',
      values: { itemCode: 'paint', uom: 'can', purchaseOrderItem: 'x' },
    },
    // A line whose item is just being chosen: the calculation puts a zero there before the price is read.
    { key: 'd', values: { itemCode: '', uom: '', rate: '0' } },
    // A saved line given away for nothing keeps its zero.
    { key: 'e', values: { itemCode: 'lid', uom: 'pc', rate: '0' } },
  ] as unknown as readonly LineDraft[]);
  const patchRow = (
    key: string,
    change: (held: Readonly<Record<string, string>>) => Record<string, string>,
  ) =>
    setRows((held) =>
      held.map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  useBuyingPrices({
    active: true,
    type: 'order',
    supplier: 's',
    priceList: '',
    currency: '',
    conversionRate: '',
    rows,
    patchRow,
  });
  return (
    <>
      {rows.map((row) => (
        <output key={row.key} data-testid={row.key}>
          {row.values.rate ?? ''}
        </output>
      ))}
      <button
        type='button'
        onClick={() => patchRow('a', (held) => ({ ...held, uom: 'can' }))}
      >
        other unit
      </button>
      <button
        type='button'
        onClick={() =>
          patchRow('d', (held) => ({ ...held, itemCode: 'lid', uom: 'pc' }))
        }
      >
        choose
      </button>
    </>
  );
}

describe('the buying price of a purchase line', () => {
  it('fills an empty line, keeps a typed price and a sourced line, follows the unit', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Lines />, { fetch: answerApi(api) });
    const rate = (key: string) => screen.getByTestId(key).textContent;

    await waitFor(() => expect(rate('a')).toBe('68000'));
    expect(rate('b')).toBe('500');
    expect(rate('c')).toBe('');
    // One call for all the lines, without the sourced one.
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0]![0].query?.lines).toBe('lid:pc,paint:kg');

    expect(rate('e')).toBe('0');
    await user.click(screen.getByRole('button', { name: 'choose' }));
    await waitFor(() => expect(rate('d')).toBe('420'));
    expect(rate('e')).toBe('0');

    await user.click(screen.getByRole('button', { name: 'other unit' }));
    await waitFor(() => expect(rate('a')).toBe('1250000'));
  });
});
