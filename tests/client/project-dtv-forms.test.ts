/** What DT Vina adds to the forms of the core: what is filled in for the person, and what the screens say. */
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list/index.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { withAmount } from '../../client/project/dtvina/cash/follow-amount.js';
import { typedCells } from '../../client/project/dtvina/contract/model.js';
import { REFUSALS } from '../../client/project/dtvina/locales/plain-errors.js';
import { plainWords } from '../../client/project/dtvina/locales/plain-words.js';
import {
  quotationsOf,
  type OpenQuotation,
} from '../../client/project/dtvina/order/quotations.js';
import { pickedFirst } from '../../client/project/dtvina/work-order/first-picks.js';

describe('a new contract', () => {
  const start = { values: { customerId: '', place: '' }, lines: {} };
  const typed = (values: Record<string, string>, byHand = true) =>
    typedCells(
      start,
      { ...start, values: { ...start.values, ...values } },
      byHand,
    );

  it('loses nothing when only the customer was chosen before the quotation', () => {
    expect(typed({ customerId: 'c1' })).toBe(0);
    expect(typed({ customerId: 'c1', place: 'Hà Nội' })).toBe(1);
    expect(typed({ customerId: 'c1' }, false)).toBe(1);
  });
});

describe('an issue of material', () => {
  const description = {
    fields: [],
    lines: [
      {
        key: 'items',
        fields: ['itemId', 'qty', 'conversionFactor', 'picked'].map((name) => ({
          name,
        })),
      },
    ],
  } as unknown as DocumentTypeDescription;
  const initial = {
    lines: {
      items: [
        { id: 'a', itemId: 'steel', qty: 5 },
        { id: 'b', itemId: 'cutter', qty: 100 },
        { id: 'c', itemId: 'steel', qty: 4 },
      ],
    },
  };
  const picked = (steel: number) =>
    pickedFirst(description, initial, [
      { itemId: 'steel', onHand: steel },
      { itemId: 'cutter', onHand: 60 },
    ]).initialDraft?.lines.items.map(({ values }) => [
      values.picked,
      Number(values.qty),
    ]);

  it('opens with the lines the warehouse holds in full ticked', () => {
    // Of the cutters, 60 of 100 are there: a tick sends those ahead.
    expect(picked(9)).toEqual([
      ['1', 5],
      ['', 60],
      ['1', 4],
    ]);
    // Two lines of one item share what there is.
    expect(picked(8)).toEqual([
      ['', 5],
      ['', 60],
      ['', 3],
    ]);
    expect(pickedFirst(description, initial, undefined).initial).toBe(
      undefined,
    );
  });
});

describe('an amount of money', () => {
  const form = {
    amount: '500',
    exchangeRate: '',
    invoices: {},
    orders: { o1: '1000' },
  };

  it('typed over one order is that of the order', () => {
    expect(withAmount(form, 'orders')?.orders).toEqual({ o1: '500' });
    expect(
      withAmount({ ...form, exchangeRate: '25' }, 'orders')?.orders,
    ).toEqual({ o1: '20' });
  });

  it('is left to the core with several orders, or with slips', () => {
    const several = { ...form, orders: { o1: '1000', o2: '1' } };
    expect(withAmount(several, 'orders')).toBeUndefined();
    expect(withAmount({ ...form, orders: {} }, 'orders')).toBeUndefined();
    expect(withAmount(form, 'invoices')).toBeUndefined();
  });
});

describe('the quotations of an order', () => {
  const one = (values: Partial<OpenQuotation>): OpenQuotation => ({
    id: 'q1',
    number: 'BG-1',
    date: null,
    validTill: null,
    left: [],
    orders: [],
    ...values,
  });
  const row = (values: Record<string, string>) => ({ key: 'k', values });

  it('are offered while a line is left that the order does not hold', () => {
    const all = [
      one({ left: ['l1', 'l2'] }),
      one({ id: 'q2', orders: [{ id: 'o9', number: 'DBH-9' }] }),
      one({ id: 'q3' }),
    ];
    const ids = (rows: Parameters<typeof quotationsOf>[1]) => {
      const { offered, taken, spent } = quotationsOf(all, rows);
      return [offered, taken, spent].map((list) => list.map(({ id }) => id));
    };
    expect(ids([])).toEqual([['q1'], [], ['q2']]);
    const first = row({ quotation: 'q1', quotationItem: 'l1' });
    const second = row({ quotation: 'q1', quotationItem: 'l2' });
    expect(ids([first])).toEqual([['q1'], ['q1'], ['q2']]);
    expect(ids([first, second])).toEqual([[], ['q1'], ['q2']]);
  });
});

describe('the refusals written anew', () => {
  const flat = (
    value: object,
    path = '',
    found = new Map<string, string>(),
  ): Map<string, string> => {
    for (const [key, inner] of Object.entries(value)) {
      const at = path ? `${path}.${key}` : key;
      if (typeof inner === 'string') found.set(at, inner);
      else if (inner && typeof inner === 'object')
        flat(inner as object, at, found);
    }
    return found;
  };
  const filled = (text = ''): string[] =>
    [...text.matchAll(/\{\{\s*(\w+)/gu)].map(([, name]) => name).sort();

  it('each stand for one of the core, and fill in what it fills in', () => {
    for (const [resource, language, at] of [
      [viVN, 'vi-VN', 0],
      [enUS, 'en-US', 1],
      [zhCN, 'zh-CN', 2],
    ] as const) {
      const was = flat(resource);
      const now = flat(plainWords(resource, language));
      for (const [code, words] of Object.entries(REFUSALS)) {
        const path = `docs.errors.${code}`;
        // Under its path, so that a failure names the sentence.
        expect({ [path]: now.get(path) }).toEqual({ [path]: words[at] });
        expect({ [path]: filled(words[at]) }).toEqual({
          [path]: was.has(path) ? filled(was.get(path)) : 'no such refusal',
        });
      }
    }
  });

  it('keep the beginning the forms look for when stock is short', () => {
    const begin = (text: string) => text.split('{{detail}}')[0];
    expect(begin(REFUSALS.ACCOUNTING_STOCK_NEGATIVE[0])).toBe(
      begin(viVN.docs.errors.ACCOUNTING_STOCK_NEGATIVE),
    );
  });
});
