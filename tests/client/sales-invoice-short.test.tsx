import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CatalogDraft,
  LineDraft,
} from '../../client/pages/catalogs/form-model';
import {
  addsToDebt,
  scanIntoSources,
  stockOfLines,
  usesShortSale,
} from '../../client/pages/sales/invoice/short/model';
import { useSalePrices } from '../../client/pages/sales/invoice/short/use-prices';
import { withoutDelivered } from '../../client/pages/sales/invoice/source-lines';

const request = vi.hoisted(() => vi.fn());
vi.mock('@nocobase/app-client', async (original) => ({
  ...(await original<object>()),
  useApiClient: () => ({ request }),
}));

const row = (key: string, values: Record<string, string>): LineDraft => ({
  key,
  values,
});

describe('short sales invoice rules', () => {
  it('keeps the full form for a return and a price reduction', () => {
    expect(usesShortSale({})).toBe(true);
    expect(usesShortSale({ isReturn: 'true' })).toBe(false);
    expect(usesShortSale({ isDebitNote: 'true' })).toBe(false);
  });

  it('counts two lines of one item from the same pile, in each line unit', () => {
    const rows = [
      row('a', { itemCode: 'i', qty: '6' }),
      row('b', { itemCode: 'i', qty: '1', conversionFactor: '10' }),
      row('c', { itemCode: 'i', qty: '1', warehouse: 'other' }),
    ];
    const context = new Map([
      ['a', { onHand: 10 }],
      ['b', { onHand: 10 }],
      ['c', { onHand: 5 }],
    ]);
    const found = stockOfLines(rows, 'main', context);
    expect(found.get('a')).toEqual({ onHand: 10, short: 0 });
    expect(found.get('b')).toEqual({ onHand: 1, short: 0.6 });
    expect(found.get('c')).toEqual({ onHand: 5, short: 0 });
  });

  it('adds to the debt only what no order or note already owes', () => {
    const rows = [
      row('a', { itemCode: 'i', netAmount: '100', deliveryNote: 'n' }),
      row('b', { itemCode: 'j', netAmount: '100', salesOrder: 'o' }),
      row('c', { itemCode: 'k', netAmount: '200' }),
    ];
    expect(addsToDebt(rows, 440, false)).toEqual({ applies: true, adds: 220 });
    expect(addsToDebt(rows, 440, true)).toEqual({ applies: true, adds: 330 });
    expect(addsToDebt(rows.slice(0, 2), 220, false).applies).toBe(false);
  });

  it('does not bill the goods of an order twice with its delivery note', () => {
    const note = row('n', { dnDetail: 'd1', soDetail: 's1', qty: '60' });
    const order = row('o', { soDetail: 's1', qty: '100' });
    expect(
      withoutDelivered([], [note, order]).added.map((one) => one.values.qty),
    ).toEqual(['60', '40']);
    // The order was taken first: it gives way when its note comes.
    const later = withoutDelivered([order], [note]);
    expect(later.held.map((one) => one.values.qty)).toEqual(['40']);
    expect(later.added).toEqual([note]);
  });

  it('scans onto a source row and never past what the document has left', () => {
    const rows = [row('a', { itemCode: 'i', qty: '1', soDetail: 's1' })];
    const match = { itemCode: 'i' } as Parameters<typeof scanIntoSources>[1];
    const left = new Map([['s1', 2]]);
    const taken = scanIntoSources(rows, match, {}, left);
    expect('qty' in taken && taken.qty).toBe(2);
    expect(
      scanIntoSources(
        [row('a', { itemCode: 'i', qty: '2', soDetail: 's1' })],
        match,
        {},
        left,
      ),
    ).toEqual({ refused: 'full', line: 1, left: 2 });
    expect(
      scanIntoSources(rows, { ...match, itemCode: 'x' }, {}, left),
    ).toEqual({ refused: 'notInSources' });
  });
});

describe('price of the short sales invoice', () => {
  beforeEach(() => {
    request.mockReset().mockResolvedValue({ data: { 'i:u': 1000 } });
  });

  const run = (first: LineDraft[]) => {
    let draft = { values: {}, lines: { items: first } } as CatalogDraft;
    const hook = renderHook(
      ({ rows }: { rows: readonly LineDraft[] }) =>
        useSalePrices({
          rows,
          customer: 'c',
          priceList: '',
          currency: '',
          active: true,
          latest: () => draft,
          change: (next) => {
            draft = next;
          },
        }),
      { initialProps: { rows: first as readonly LineDraft[] } },
    );
    const rerender = (rows: LineDraft[]): void => {
      draft = { ...draft, lines: { items: rows } };
      hook.rerender({ rows });
    };
    return {
      rerender,
      typed: (key: string) => hook.result.current(key),
      price: () => draft.lines.items?.[0]?.values.rate,
    };
  };

  it('fills the price of a chosen item and leaves a typed one', async () => {
    const empty = row('a', {});
    const form = run([empty]);
    form.rerender([row('a', { itemCode: 'i', uom: 'u', rate: '0' })]);
    await waitFor(() => expect(form.price()).toBe('1000'));
    form.typed('a');
    form.rerender([row('a', { itemCode: 'i', uom: 'u', rate: '900' })]);
    expect(form.price()).toBe('900');
  });

  it('keeps the price of a saved line that comes back under a new key', () => {
    const form = run([row('a', { itemCode: 'i', uom: 'u', rate: '900' })]);
    form.rerender([row('saved', { itemCode: 'i', uom: 'u', rate: '900' })]);
    expect(request).not.toHaveBeenCalled();
    expect(form.price()).toBe('900');
  });

  it('writes nothing when no list has a price', async () => {
    request.mockResolvedValue({ data: {} });
    const form = run([row('a', {})]);
    form.rerender([row('a', { itemCode: 'i', uom: 'u', rate: '0' })]);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(form.price()).toBe('0');
  });
});
