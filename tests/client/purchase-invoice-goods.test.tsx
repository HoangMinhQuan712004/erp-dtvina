import { cleanup, render } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  goodsCell,
  type GoodsLine,
  type InvoiceGoods,
} from '../../client/pages/purchasing/invoice/goods-model';

const line = (patch: Partial<GoodsLine>): GoodsLine => ({
  id: 'row',
  mode: 'matched',
  qty: 10,
  receivedQty: 8,
  missingQty: 0,
  awaitingQty: 0,
  missingHandling: null,
  receipt: null,
  order: null,
  ...patch,
});

const shown = (one: GoodsLine, column: string): string => {
  const goods: InvoiceGoods = {
    currency: 'VND',
    awaitingAdjustment: false,
    lines: [one],
    choices: [],
  };
  const cell = goodsCell(goods, column, 'row', 'vi-VN', (key) => key);
  const { container } = render(
    createElement('div', null, cell as ReactNode | null),
  );
  const text = container.textContent ?? '';
  cleanup();
  return text;
};

describe('the goods columns of a purchase invoice', () => {
  afterEach(cleanup);

  it('counts goods awaited once, not once as missing and again as awaited', () => {
    const waiting = line({
      missingQty: 2,
      awaitingQty: 2,
      missingHandling: 'await',
    });
    expect(shown(waiting, 'missing')).toBe('2');
    expect(shown(waiting, 'received')).toBe('8');
  });

  it('shows what is missing before the buyer has said what happens to it', () => {
    const open = line({ missingQty: 2 });
    expect(shown(open, 'missing')).toBe('2');
    expect(shown(open, 'received')).toBe('8');
  });
});
