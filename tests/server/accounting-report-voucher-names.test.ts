import { describe, expect, it } from 'vitest';

import enUS from '../../server/locales/en-US.js';
import viVN from '../../server/locales/vi-VN.js';
import zhCN from '../../server/locales/zh-CN.js';
import { voucherTypeName } from '../../server/accounting/reports/output/sources-books.js';

// A file never names a voucher type by its key ("asset", "accountingReports.voucherTypes.asset"): the screen's word, then the
// server's word in the person's language, else "Other voucher". `.agents/rules/import-export.md`, "Mẫu xuất báo cáo".

/** Every voucher type that writes the general ledger (the registry's accounting types and the posting jobs' own types). */
const LEDGER_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
  'asset',
  'assetRepair',
  'assetCapitalization',
  'assetValueAdjustment',
  'periodClosingVoucher',
  'exchangeRateRevaluation',
  'exchangeGainOrLoss',
  'depreciationEntry',
  'assetDisposal',
];

const translator =
  (locale: unknown) =>
  (key: string): string => {
    let node: unknown = locale;
    for (const part of key.split('.'))
      node =
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined;
    return typeof node === 'string' ? node : key;
  };

describe('the name of a voucher type in a report file', () => {
  for (const [name, locale] of [
    ['vi-VN', viVN],
    ['en-US', enUS],
    ['zh-CN', zhCN],
  ] as const) {
    it(`names every ledger voucher type in ${name}, never by its key`, () => {
      const t = translator(locale);
      const names = LEDGER_TYPES.map((type) => voucherTypeName({ t }, type));
      for (const [at, word] of names.entries()) {
        expect(word).not.toBe(LEDGER_TYPES[at]);
        expect(word).not.toContain('accountingReports');
        expect(word).not.toBe(t('accountingReports.rows.otherVoucher'));
      }
      expect(new Set(names).size).toBe(names.length);
    });
  }

  it('prefers the screen\'s word, and a type nobody names reads "other voucher"', () => {
    const t = translator(viVN);
    expect(
      voucherTypeName(
        { t, labels: { 'voucherType:asset': 'Tài sản (màn hình)' } },
        'asset',
      ),
    ).toBe('Tài sản (màn hình)');
    expect(voucherTypeName({ t }, 'someFutureType')).toBe('Chứng từ khác');
    expect(voucherTypeName({ t }, null)).toBe('');
  });
});
