// A line's details say words, never a stored id or an untranslated key (owner 2026-12-05, a journal line's sub-line read
// "Loại chứng từ tham chiếu: accounting.journalEntry.options.referenceType.asset" and "Chứng từ tham chiếu: 2fa5c581-…").
import { describe, expect, it } from 'vitest';

import {
  looksRaw,
  planDetails,
  type DocDetail,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { JOURNAL_REFERENCE_TYPES } from '../../server/accounting/journal-types.js';

const info = (key: string, value: string): DocDetail => ({
  key,
  label: key,
  kind: 'info',
  value,
});

describe('looksRaw', () => {
  it('knows a stored id and a locale key', () => {
    expect(looksRaw('2fa5c581-e444-4c65-9bc0-c10e8b4b5dee')).toBe(true);
    expect(looksRaw('Phiếu 2fa5c581-e444-4c65-9bc0-c10e8b4b5dee')).toBe(true);
    expect(
      looksRaw('accounting.journalEntry.options.referenceType.asset'),
    ).toBe(true);
  });

  it('lets words, numbers and ordinary dotted texts through', () => {
    expect(looksRaw('TS-2026-00168 Máy tiện')).toBe(false);
    expect(looksRaw('211 Tài sản cố định hữu hình')).toBe(false);
    expect(looksRaw('1.000.000')).toBe(false);
    expect(looksRaw('report.final.pdf')).toBe(false);
    expect(looksRaw('')).toBe(false);
  });
});

describe('planDetails leaves raw text out', () => {
  it('shows no sub-line and no panel for texts that are an id or a key', () => {
    const plan = planDetails([
      info('referenceType', 'accounting.journalEntry.options.referenceType.asset'),
      info('referenceName', '2fa5c581-e444-4c65-9bc0-c10e8b4b5dee'),
    ]);
    expect(plan.sub).toHaveLength(0);
    expect(plan.info).toHaveLength(0);
    expect(plan.panel).toBe(false);
  });

  it('keeps the texts that are words', () => {
    const plan = planDetails([
      info('referenceType', 'Tài sản'),
      info('referenceName', 'TS-2026-00168 Máy tiện'),
    ]);
    expect(plan.sub).toHaveLength(2);
  });
});

describe('every reference type a journal line can hold has its words', () => {
  const bundles = { 'en-US': enUS, 'vi-VN': viVN, 'zh-CN': zhCN } as const;
  for (const [name, bundle] of Object.entries(bundles))
    it(`in ${name}`, () => {
      const options = (
        bundle as unknown as {
          accounting: {
            journalEntry: {
              options: { referenceType: Record<string, string> };
            };
          };
        }
      ).accounting.journalEntry.options.referenceType;
      for (const type of JOURNAL_REFERENCE_TYPES)
        expect(options[type], `${name} ${type}`).toBeTruthy();
    });
});
