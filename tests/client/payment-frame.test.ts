// The payment entry on the shared record frame (wave 4b; record-layout.md rules 17, 24, 27, 28): the body has no fold, the
// property column keeps its group order (Tiền, Phân bổ, Tài khoản, Kế toán, Khác), the money group has no "Cân" and the
// difference is a row of the allocation group; the first tab counts the allocation and the strings exist in every language.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { messages as enUS } from '../../client/locales/accounting-payment/en-US.js';
import { messages as viVN } from '../../client/locales/accounting-payment/vi-VN.js';
import { messages as zhCN } from '../../client/locales/accounting-payment/zh-CN.js';

const source = (file: string): string =>
  readFileSync(
    resolve(__dirname, '../../client/pages/accounting', file),
    'utf8',
  );

const form = source('payments/form.tsx');
const drawer = source('payments/record-drawer.tsx');

describe('the payment form body', () => {
  it('has no fold, no totals box and no dimensions fold', () => {
    expect(form).not.toMatch(/\bDocFold\b/u);
    expect(form).not.toMatch(/\bDocTotals\b/u);
    expect(form).not.toMatch(/\bDimensionsFold\b/u);
  });

  it('puts taxes and deductions as open sections under the allocation table', () => {
    const lines = form.slice(form.indexOf('{allocationSection}'));
    const order = [
      '{allocationSection}',
      '{taxesSection}',
      '{deductionsSection}',
      '{gainLoss}',
    ].map((marker) => lines.indexOf(marker));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('the property column', () => {
  it('keeps the group order Tiền, Phân bổ, Tài khoản, Kế toán, Khác', () => {
    const keys = [
      'accountingPayment.groupMoney',
      'accountingPayment.groupAllocation',
      'accountingPayment.groupAccounts',
      'accountingPayment.groupOther',
    ];
    const at = keys.map((key) => form.indexOf(key));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('has the tax template above the taxes table, not in the money group', () => {
    const money = form.slice(
      form.indexOf('const moneyGroup'),
      form.indexOf('const allocationGroup'),
    );
    expect(money).not.toMatch(/TaxesAndChargesTemplate/u);
    const taxes = form.slice(
      form.indexOf('const taxesSection'),
      form.indexOf('const deductionsSection'),
    );
    expect(
      taxes.indexOf("cell('salesTaxesAndChargesTemplate')"),
    ).toBeGreaterThan(-1);
    expect(taxes.indexOf("cell('salesTaxesAndChargesTemplate')")).toBeLessThan(
      taxes.indexOf('<TaxesTable'),
    );
  });

  it('has the difference as a row of the allocation group, not of the money group', () => {
    const allocation = form.slice(form.indexOf('const allocationGroup'));
    const money = form.slice(
      form.indexOf('const moneyGroup'),
      form.indexOf('const allocationGroup'),
    );
    expect(allocation).toMatch(/difference/iu);
    expect(money).not.toMatch(/accountingPayment\.summary\.difference/u);
  });

  it('prints "Đã phân bổ" once: the money group does not carry it', () => {
    const money = form.slice(
      form.indexOf('const moneyGroup'),
      form.indexOf('const allocationGroup'),
    );
    expect(money).not.toMatch(/summary\.allocated\b/u);
  });
});

describe('the record drawer and the strings', () => {
  it('counts the first tab and keeps the Người group to the record page', () => {
    expect(drawer).toMatch(/tabs\.allocation/u);
    expect(drawer).toMatch(/count: infoCount/u);
    expect(drawer).toMatch(/propertyColumn/u);
  });

  it('has the group and tab strings in every language', () => {
    for (const locale of [enUS, viVN, zhCN]) {
      for (const key of [
        'groupMoney',
        'groupAllocation',
        'groupAccounts',
        'groupOther',
        'taxesTitle',
      ] as const) {
        expect(typeof locale[key]).toBe('string');
      }
      expect(typeof locale.tabs.allocation).toBe('string');
      expect(typeof locale.tabs.deductions).toBe('string');
    }
  });
});
