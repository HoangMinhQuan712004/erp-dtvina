import type { ConditionNode, FlowChange } from '@erp2/approval-graph';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/luong-duyet/en-US.js';
import viVN from '../../client/locales/luong-duyet/vi-VN.js';
import zhCN from '../../client/locales/luong-duyet/zh-CN.js';
import { changeSentence } from '../../client/pages/settings/process/flow/log-words.js';

/** A translator over the real messages: nested keys under `luongDuyet`, `{{name}}` filled in, a missing key left as its key. */
function translator(messages: unknown) {
  return (key: string, options?: Record<string, unknown>): string => {
    let node: unknown = { luongDuyet: messages };
    for (const part of key.split('.'))
      node = (node as Record<string, unknown> | undefined)?.[part];
    if (typeof node !== 'string')
      return typeof options?.defaultValue === 'string'
        ? options.defaultValue
        : key;
    return node.replace(/\{\{(\w+)\}\}/gu, (_, name: string) =>
      String(options?.[name] ?? ''),
    );
  };
}
const vi = translator(viVN);

const branch = (key: string, label?: string) =>
  ({ key, active: true, next: 'j', ...(label ? { label } : {}) }) as const;
const fork = (labels: Record<string, string> = {}): ConditionNode => ({
  id: 'amount',
  kind: 'condition',
  join: 'j',
  rule: {
    kind: 'ranges',
    field: 'total',
    bounds: [1_000_000, 10_000_000],
    empty: 'low',
  },
  branches: [
    branch('low', labels.low),
    branch('mid', labels.mid),
    branch('high', labels.high),
  ],
});
const fieldTitle = (name: string) =>
  name === 'total' ? 'Tổng thanh toán' : name;

describe('the sentence of a change carries the old and the new value', () => {
  it('a moved bound says both amounts in millions', () => {
    const change: FlowChange = {
      op: 'change',
      what: 'bound',
      node: 'amount',
      in: fork(),
      field: 'rule',
      from: 10_000_000,
      to: 20_000_000,
    };
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Đổi mốc 10 triệu thành 20 triệu',
    );
  });

  it('an added bound names the field when the page knows it', () => {
    const change: FlowChange = {
      op: 'add',
      what: 'bound',
      node: 'amount',
      in: fork(),
      to: 1_000_000,
    };
    expect(changeSentence(vi, change, 'vi-VN', { fieldTitle })).toBe(
      'Thêm mốc 1 triệu ở Tổng thanh toán',
    );
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Thêm mốc chia nhánh 1 triệu',
    );
  });

  it('a time limit set on a step says which branch and how long', () => {
    const change: FlowChange = {
      op: 'change',
      what: 'step',
      node: 's2',
      title: 'Kế toán trưởng',
      field: 'due',
      from: [null, null],
      to: [48, null],
      in: fork(),
      branch: 'high',
    };
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Kế toán trưởng (Từ 10 triệu): đặt hạn 2 ngày',
    );
  });

  it('a changed time limit says from and to, hours when not whole days', () => {
    const change: FlowChange = {
      op: 'change',
      what: 'step',
      node: 's2',
      title: 'Kế toán trưởng',
      field: 'due',
      from: [48, null],
      to: [36, null],
    };
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Kế toán trưởng: đổi hạn từ 2 ngày sang 36 giờ',
    );
  });

  it('a rejection sent to the previous step names it, or the submitter when there is none', () => {
    const base: FlowChange = {
      op: 'change',
      what: 'step',
      node: 's2',
      title: 'Kế toán trưởng',
      field: 'reject',
      from: ['submitter', null],
      to: ['previous', null],
      in: fork(),
      branch: 'high',
    };
    expect(changeSentence(vi, base, 'vi-VN')).toBe(
      'Kế toán trưởng (Từ 10 triệu): Từ chối → Bước ngay trước, trước là Người lập',
    );
    expect(
      changeSentence(vi, { ...base, previous: 'Trưởng đơn vị' }, 'vi-VN'),
    ).toBe(
      'Kế toán trưởng (Từ 10 triệu): Từ chối → Bước ngay trước, trước là Trưởng đơn vị',
    );
  });

  it('a rejection sent to a chosen step names that step', () => {
    const change: FlowChange = {
      op: 'change',
      what: 'step',
      node: 's2',
      title: 'Giám đốc',
      field: 'reject',
      from: ['previous', null],
      to: ['step', 's1'],
      toStep: 'Trưởng đơn vị',
    };
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Giám đốc: Từ chối → Bước Trưởng đơn vị',
    );
  });

  it('a decision mode says the old way and the new one', () => {
    const change: FlowChange = {
      op: 'change',
      what: 'step',
      node: 's2',
      title: 'Giám đốc',
      field: 'decide',
      from: ['one', null],
      to: ['quorum', 2],
    };
    expect(changeSentence(vi, change, 'vi-VN')).toBe(
      'Giám đốc: đổi cách quyết định từ Một người duyệt là đủ sang Số người cần duyệt (2)',
    );
  });

  it('a step added or removed inside a branch says the branch', () => {
    const add: FlowChange = {
      op: 'add',
      what: 'step',
      node: 's9',
      title: 'Giám đốc',
      after: 'Kế toán trưởng',
      in: fork(),
      branch: 'high',
    };
    expect(changeSentence(vi, add, 'vi-VN')).toBe(
      'Thêm bước Giám đốc sau bước Kế toán trưởng ở nhánh Từ 10 triệu',
    );
    expect(changeSentence(vi, { ...add, op: 'remove' }, 'vi-VN')).toBe(
      'Bỏ bước Giám đốc ở nhánh Từ 10 triệu',
    );
  });

  it('a renamed or switched-off branch is worded by its name, not "chưa đặt tên"', () => {
    const named = fork({ high: 'Lớn' });
    expect(
      changeSentence(
        vi,
        {
          op: 'change',
          what: 'branch',
          node: 'amount',
          branch: 'high',
          in: named,
          field: 'label',
          from: '',
          to: 'Lớn',
        },
        'vi-VN',
      ),
    ).toBe('Đổi tên nhánh Từ 10 triệu thành Lớn');
    expect(
      changeSentence(
        vi,
        {
          op: 'change',
          what: 'branch',
          node: 'amount',
          branch: 'mid',
          in: fork(),
          field: 'active',
          from: true,
          to: false,
        },
        'vi-VN',
      ),
    ).toBe('Tắt nhánh Từ 1 triệu đến dưới 10 triệu');
  });

  it('every language has the keys the sentences use', () => {
    const flat = (value: unknown, prefix = ''): string[] =>
      value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, child]) =>
            flat(child, `${prefix}${key}.`),
          )
        : [prefix.slice(0, -1)];
    const change = (messages: unknown) =>
      flat((messages as { log: { change: unknown } }).log.change).sort();
    expect(change(enUS)).toEqual(change(viVN));
    expect(change(zhCN)).toEqual(change(viVN));
  });
});
