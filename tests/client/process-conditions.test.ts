// docs/design/lam-lai-5-module.md, "Điều kiện": money is typed the way it is said ("500tr"), read back the way it is said
// ("500 triệu"), and a range on one field is one sentence.
import { describe, expect, it } from 'vitest';

import {
  amountWords,
  conditionsSentence,
  type FlowField,
} from '../../client/pages/settings/process/flow-model.js';
import {
  marksFor,
  parseShorthand,
} from '../../client/lib/grouped-number.js';

const vi = marksFor('vi-VN');
const en = marksFor('en-US');
const words: Record<string, string> = {
  'conditionEditor.million': '{{n}} triệu',
  'conditionEditor.billion': '{{n}} tỷ',
  'process.admin.flow.condition.and': ' và ',
  'process.admin.flow.condition.sentence.gt': '{{field}} trên {{value}}',
  'process.admin.flow.condition.sentence.between':
    '{{field}} từ {{value}} đến {{to}}',
};
const t = (key: string, options: Record<string, unknown> = {}): string =>
  (words[key] ?? key).replace(/\{\{(\w+)\}\}/gu, (_, name: string) =>
    String(options[name] ?? ''),
  );
const fields: FlowField[] = [
  { name: 'grandTotal', kind: 'decimal', title: 'Tổng thanh toán' },
];
const names = {
  user: () => undefined,
  unit: () => undefined,
  role: (k: string) => k,
};

describe('typing money the way it is said', () => {
  it('reads tr, triệu, k, ty and a decimal mark', () => {
    expect(parseShorthand('500tr', vi)).toBe(500_000_000);
    expect(parseShorthand('1,5 ty', vi)).toBe(1_500_000_000);
    expect(parseShorthand('20k', vi)).toBe(20_000);
    expect(parseShorthand('2 triệu', vi)).toBe(2_000_000);
    expect(parseShorthand('1.5b', en)).toBe(1_500_000_000);
  });
  it('is not a shorthand when there is no unit or the number is broken', () => {
    expect(parseShorthand('500', vi)).toBeNull();
    expect(parseShorthand('tr', vi)).toBeNull();
    expect(parseShorthand('5x', vi)).toBeNull();
  });
});

describe('reading money back', () => {
  it('says round amounts in millions and billions, others in full', () => {
    expect(amountWords(500_000_000, 'vi-VN', t)).toBe('500 triệu');
    expect(amountWords(1_500_000_000, 'vi-VN', t)).toBe('1,5 tỷ');
    expect(amountWords(1_234_567, 'vi-VN', t)).toBe('1.234.567');
    expect(amountWords(50_000, 'vi-VN', t)).toBe('50.000');
  });
  it('writes one condition and a range as sentences', () => {
    expect(
      conditionsSentence(
        [{ field: 'grandTotal', op: 'gt', value: 500_000_000 }],
        fields,
        t,
        names,
        'vi-VN',
        '',
      ),
    ).toBe('Tổng thanh toán trên 500 triệu');
    expect(
      conditionsSentence(
        [
          { field: 'grandTotal', op: 'gte', value: 10_000_000 },
          { field: 'grandTotal', op: 'lte', value: 50_000_000 },
        ],
        fields,
        t,
        names,
        'vi-VN',
        '',
      ),
    ).toBe('Tổng thanh toán từ 10 triệu đến 50 triệu');
  });
});
