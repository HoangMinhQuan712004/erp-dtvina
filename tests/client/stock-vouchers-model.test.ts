import { describe, expect, it } from 'vitest';

import type {
  CatalogDraft,
  LineDraft,
} from '../../client/pages/catalogs/form-model.js';
import {
  editedCells as countEdited,
  figuresOf,
  keeps,
  mergeFetched,
  openingUsedProblems,
  parsePasted,
  sheetNumber,
  totalsOf,
} from '../../client/pages/stock/count/model.js';
import {
  carryHeadWarehouse,
  daysSince,
  editedCells as entryEdited,
  shortRows,
} from '../../client/pages/stock/entry/model.js';

const row = (key: string, values: Record<string, string>): LineDraft => ({
  key,
  values,
});

describe('count figures (docs/design/kho-ui.md, mục 2)', () => {
  it('keeps the book figure of a line that is not counted', () => {
    const figures = figuresOf(
      row('a', {
        itemCode: 'x',
        currentQty: '10',
        currentValuationRate: '100',
      }),
    );
    expect(figures.state).toBe('uncounted');
    expect(figures.diffQty).toBe(0);
    expect(figures.diffValue).toBe(0);
  });

  it('works a shortage and a surplus out at the book rate', () => {
    const short = figuresOf(
      row('a', {
        itemCode: 'x',
        bookQty: '200',
        bookRate: '185.6',
        qty: '198.5',
      }),
    );
    expect(short.state).toBe('short');
    expect(short.diffQty).toBe(-1.5);
    expect(short.diffValue).toBe(-278.4);
    const over = figuresOf(
      row('b', { itemCode: 'y', bookQty: '186', bookRate: '214', qty: '187' }),
    );
    expect(over.state).toBe('over');
    expect(over.diffValue).toBe(214);
    expect(
      figuresOf(
        row('c', { itemCode: 'z', bookQty: '5', bookRate: '10', qty: '5' }),
      ).state,
    ).toBe('match');
  });

  it('totals the lines and filters them', () => {
    const rows = [
      row('1', { itemCode: 'a', bookQty: '10', bookRate: '100', qty: '9' }),
      row('2', { itemCode: 'b', bookQty: '10', bookRate: '100', qty: '12' }),
      row('3', { itemCode: 'c', bookQty: '10', bookRate: '100', qty: '10' }),
      row('4', { itemCode: 'd', bookQty: '10', bookRate: '100' }),
    ];
    const totals = totalsOf(rows);
    expect(totals).toMatchObject({
      total: 4,
      counted: 3,
      uncounted: 1,
      match: 1,
      differing: 2,
    });
    expect(totals.short).toEqual({ lines: 1, value: 100 });
    expect(totals.over).toEqual({ lines: 1, value: 200 });
    expect(totals.net).toBe(100);
    expect(rows.filter((item) => keeps(item, 'differing'))).toHaveLength(2);
    expect(rows.filter((item) => keeps(item, 'uncounted'))).toHaveLength(1);
    expect(rows.filter((item) => keeps(item, 'match'))).toHaveLength(1);
  });

  it('keeps a counted figure when the warehouse is fetched again and adds the new pairs', () => {
    const rows = [
      row('1', {
        itemCode: 'a',
        warehouse: 'w',
        qty: '7',
        bookQty: '9',
        bookRate: '1',
      }),
    ];
    const merged = mergeFetched(rows, [
      {
        itemCode: 'a',
        itemName: 'A',
        warehouse: 'w',
        bookQty: 10,
        valuationRate: 2,
        stockUom: 'kg',
      },
      {
        itemCode: 'b',
        itemName: 'B',
        warehouse: 'w',
        bookQty: 4,
        valuationRate: 3,
        stockUom: 'kg',
      },
    ]);
    expect(merged.kept).toBe(1);
    expect(merged.added).toBe(1);
    expect(merged.rows).toHaveLength(2);
    expect(merged.rows[0]?.values.qty).toBe('7');
    expect(merged.rows[0]?.values.bookQty).toBe('10');
    expect(merged.rows[1]?.values.itemCode).toBe('b');
  });

  it('does not count what the server derives as an edit', () => {
    const base: CatalogDraft = {
      values: { purpose: 'stockReconciliation' },
      lines: { items: [row('1', { itemCode: 'a', qty: '1' })] },
    };
    const same: CatalogDraft = {
      values: { purpose: 'stockReconciliation', differenceAmount: '5' },
      lines: {
        items: [
          row('1', { itemCode: 'a', qty: '1', currentQty: '3', itemName: 'A' }),
        ],
      },
    };
    expect(countEdited(base, same)).toBe(0);
    const typed: CatalogDraft = {
      ...same,
      lines: { items: [row('1', { itemCode: 'a', qty: '2' })] },
    };
    expect(countEdited(base, typed)).toBe(1);
  });
});

describe('stock entry model', () => {
  it('names the rows an issue takes more than the stock holds', () => {
    const rows = [
      row('1', { itemCode: 'a', qty: '999' }),
      row('2', { itemCode: 'b', qty: '1' }),
    ];
    const short = shortRows(
      rows,
      'materialIssue',
      new Map([
        [
          '1',
          {
            itemCode: 'a',
            warehouse: 'w',
            onHand: 150,
            otherWarehouses: [],
            estimatedRate: 1,
            provisional: true,
            shortBy: 849,
            drafts: [],
          },
        ],
        [
          '2',
          {
            itemCode: 'b',
            warehouse: 'w',
            onHand: 5,
            otherWarehouses: [],
            estimatedRate: 1,
            provisional: false,
            shortBy: 0,
            drafts: [],
          },
        ],
      ]),
    );
    expect(short.map((item) => item.key)).toEqual(['1']);
    expect(short[0]?.shortBy).toBe(849);
  });

  it('shows no shortage for a receipt', () => {
    expect(
      shortRows(
        [row('1', { itemCode: 'a', qty: '9' })],
        'materialReceipt',
        new Map(),
      ),
    ).toEqual([]);
  });

  it('counts the cells a person changed, not the ones the server filled', () => {
    const base: CatalogDraft = {
      values: { fromWarehouse: 'w' },
      lines: { items: [row('1', { itemCode: 'a', qty: '1' })] },
    };
    const draft: CatalogDraft = {
      values: { fromWarehouse: 'w' },
      lines: { items: [row('1', { itemCode: 'a', qty: '2' })] },
    };
    expect(entryEdited(base, base)).toBe(0);
    expect(entryEdited(base, draft)).toBeGreaterThan(0);
  });

  it('counts the days a transfer has been on the road', () => {
    expect(daysSince('2026-12-10', new Date('2026-12-15T10:00:00'))).toBe(5);
    expect(daysSince('', new Date('2026-12-15T10:00:00'))).toBe(0);
  });
});

describe('rows pasted from a sheet into an opening stock', () => {
  it('reads Vietnamese and English numbers', () => {
    expect(sheetNumber('1.234,5')).toBe(1234.5);
    expect(sheetNumber('1,234.5')).toBe(1234.5);
    expect(sheetNumber('450')).toBe(450);
    expect(sheetNumber('180.000')).toBe(180000);
    expect(sheetNumber('kg')).toBeUndefined();
  });

  it('takes item, warehouse, quantity, rate; the warehouse column may be left out when the head has one', () => {
    expect(
      parsePasted('Cà phê\tKho A\t450\t180.000\nSiro\tKho B\t12\t60.500', ''),
    ).toEqual([
      { item: 'Cà phê', warehouse: 'Kho A', qty: 450, rate: 180000 },
      { item: 'Siro', warehouse: 'Kho B', qty: 12, rate: 60500 },
    ]);
    expect(
      parsePasted('Cà phê\t450\t180.000\nSiro\t12\t60.500', 'w-1'),
    ).toEqual([
      { item: 'Cà phê', warehouse: 'w-1', qty: 450, rate: 180000 },
      { item: 'Siro', warehouse: 'w-1', qty: 12, rate: 60500 },
    ]);
    expect(parsePasted('one line without a tab', '')).toBeUndefined();
  });
});

describe('the refusal of an opening line on a pair that moved', () => {
  it('puts one sentence on the line, naming the warehouse and the day', () => {
    const error = {
      reason: 'ACCOUNTING_STOCK_COUNT_OPENING_USED',
      payload: {
        error: {
          metadata: {
            itemName: 'Ly giấy',
            warehouseName: 'Cửa hàng Lê Lợi',
            since: '2026-12-03',
          },
        },
      },
    };
    const found = openingUsedProblems(
      error,
      { 'lines.items.3.itemCode': 'x' },
      (values) => `${values.warehouse} từ ${values.since}`,
      (day) => day.split('-').reverse().join('/'),
    );
    expect(found).toEqual({
      'lines.items.3.itemCode': 'Cửa hàng Lê Lợi từ 03/12/2026',
    });
  });
});

describe('the head warehouse of a stock entry (ERPNext set_warehouse)', () => {
  const draft: CatalogDraft = {
    values: { fromWarehouse: 'a', toWarehouse: 'b' },
    lines: {
      items: [
        row('1', { sWarehouse: 'a', tWarehouse: 'b' }),
        row('2', { sWarehouse: 'own', tWarehouse: 'transit' }),
        row('3', {}),
      ],
    },
  };

  it('moves the rows holding the old one and keeps the rows with their own', () => {
    const next = carryHeadWarehouse(draft, 'toWarehouse', 'c');
    expect(next.values.toWarehouse).toBe('c');
    expect(next.lines.items?.map((line) => line.values.tWarehouse)).toEqual([
      'c',
      'transit',
      undefined,
    ]);
    const source = carryHeadWarehouse(draft, 'fromWarehouse', 'd');
    expect(source.lines.items?.map((line) => line.values.sWarehouse)).toEqual([
      'd',
      'own',
      undefined,
    ]);
  });

  it('leaves the rows alone when the head had none', () => {
    const empty = { ...draft, values: {} };
    expect(carryHeadWarehouse(empty, 'fromWarehouse', 'd').lines.items).toEqual(
      draft.lines.items,
    );
  });
});
