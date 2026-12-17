// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { documentTags } from '../../server/print/dto.js';
import {
  REGIME_SEEDS,
  SEED_TEMPLATES,
  shippedTemplate,
} from '../../server/print/seeds.js';
import { tagPaths, COMMON_TAGS } from '../../server/print/tags.js';
import { checkTemplate } from '../../server/print/template-check.js';
import { purchasingDocumentTypes } from '../../server/purchasing/documents.js';
import { stockVoucherTypes } from '../../server/stock/documents.js';

/**
 * The stock forms 01 - VT, 02 - VT and 05 - VT (K2p): each regime has its own file in the words of its circular, the tags they name are
 * the tags the target offers, and the words are those of `tests/fixtures/circulars/kho/vt-forms.json`, which is copied from the text
 * of the circulars (`storage/ui-workflow/kho/k2p/doi-chieu.mjs` checks that copy against the circulars themselves, line by line).
 * The prints made from real vouchers are in `stock-print-tt99.test.ts` and `stock-print-tt133.test.ts`.
 */

interface Words {
  readonly formLine: string;
  readonly title: string;
  readonly numberLabel: string | null;
  readonly info: readonly { segments?: readonly string[]; plain?: string }[];
  readonly members?: readonly { role: string }[];
  readonly memberSegments?: readonly string[];
  readonly afterMembers?: string;
  readonly signers: readonly { title: string; extra?: string; hint: string }[];
  readonly subtitle?: string;
  readonly opinion?: string;
}
const fixture = JSON.parse(
  readFileSync(
    path.join(import.meta.dirname, '../fixtures/circulars/kho/vt-forms.json'),
    'utf8',
  ),
) as {
  tt99: { issuedLine: string; note: string; forms: Record<string, Words> };
  tt133: { issuedLine: string; note: null; forms: Record<string, Words> };
  common: Record<string, any>;
};

const FILES = {
  tt99: {
    '01-VT': 'phieu-nhap-kho-01-vt.docx',
    '02-VT': 'phieu-xuat-kho-02-vt.docx',
    '03-VT': 'bien-ban-kiem-nghiem-03-vt.docx',
    '05-VT': 'bien-ban-kiem-ke-05-vt.docx',
  },
  tt133: {
    '01-VT': 'phieu-nhap-kho-01-vt-133.docx',
    '02-VT': 'phieu-xuat-kho-02-vt-133.docx',
    '03-VT': 'bien-ban-kiem-nghiem-03-vt-133.docx',
    '05-VT': 'bien-ban-kiem-ke-05-vt-133.docx',
  },
} as const;

/** The paragraphs of a template, tags included, one string each. */
async function paragraphs(file: string): Promise<string[]> {
  const zip = await JSZip.loadAsync(shippedTemplate(file));
  const xml = await zip.file('word/document.xml')!.async('string');
  return xml
    .split('</w:p>')
    .map((part) =>
      part
        .replace(/<[^>]+>/gu, '')
        .replaceAll('&amp;', '&')
        .replace(/\s+/gu, ' ')
        .trim(),
    )
    .filter(Boolean);
}

/** An expectation that names itself when it fails (`expect(x, message)` is not allowed by the linter). */
const verdict = (label: string, ok: boolean): void => {
  expect({ label, ok }).toEqual({ label, ok: true });
};

/** The forms of a goods receipt only. */
const INSPECTION = '03-VT';

const stock = (key: string) =>
  stockVoucherTypes().find((type) => type.key === key)!;

describe('the stock forms are shipped, by regime', () => {
  it('has a seed for each form and regime, the 133 ones tied to the 133 regime', () => {
    for (const regime of ['tt99', 'tt133'] as const)
      for (const form of ['01-VT', '02-VT', '05-VT'] as const) {
        const seed = SEED_TEMPLATES.find(
          (item) => item.file === FILES[regime][form],
        );
        verdict(`${regime} ${form}`, seed !== undefined);
        expect(REGIME_SEEDS[seed!.seedKey]).toBe(regime);
        expect(seed!.targetKind).toBe('document');
        expect(seed!.targetKey).toBe(
          form === '05-VT' ? 'stockReconciliation' : 'stockEntry',
        );
        // 01 - VT is for a receipt; 02 - VT has no condition and takes an issue and a transfer.
        // 05 - VT is for a count only: an opening stock is no count and has its own sheet.
        expect(seed!.whenValue).toBe(
          {
            '01-VT': 'materialReceipt',
            '02-VT': undefined,
            '05-VT': 'stockReconciliation',
          }[form],
        );
        expect(seed!.name).toContain(`Mẫu số ${form.replace('-', ' - ')}`);
      }
  });

  it('prints an opening stock on the standard sheet, not on 05 - VT, for both regimes', async () => {
    const seed = SEED_TEMPLATES.find(
      (item) => item.seedKey === 'stockReconciliation.opening',
    )!;
    expect(seed.targetKey).toBe('stockReconciliation');
    expect(seed.whenField).toBe('purpose');
    expect(seed.whenValue).toBe('openingStock');
    expect(REGIME_SEEDS[seed.seedKey]).toBeUndefined();
    const text = (await paragraphs(seed.file)).join('\n');
    // The head of the company, then the title and the columns the sheet names.
    expect(text).toContain('{d.company.name}');
    for (const word of [
      'Phiếu nhập tồn đầu kỳ',
      'Mã hàng',
      'Tên mặt hàng',
      'Kho',
      'Số lượng',
      'Đơn giá',
      'Thành tiền',
      'Cộng',
    ])
      verdict(word, text.includes(word));
    expect(text).not.toContain('Biên bản');
    const offered = tagPaths([
      ...COMMON_TAGS,
      ...documentTags(stock('stockReconciliation')),
    ]);
    const checked = await checkTemplate(shippedTemplate(seed.file), 'docx');
    for (const tag of checked.tags) {
      const normal = tag
        .replace(/^\{d\./u, '')
        .replace(/[:}].*$/u, '')
        .replace(/\[i\+1\]/gu, '[i]');
      verdict(
        `${seed.file}: ${tag}`,
        offered.has(normal) || normal.startsWith('company.'),
      );
    }
  });

  it('names only tags its target offers, and no tag of the page head of a company document', async () => {
    for (const regime of ['tt99', 'tt133'] as const)
      for (const form of ['01-VT', '02-VT', '05-VT'] as const) {
        const file = FILES[regime][form];
        const type = stock(
          form === '05-VT' ? 'stockReconciliation' : 'stockEntry',
        );
        const offered = tagPaths([...COMMON_TAGS, ...documentTags(type)]);
        const checked = await checkTemplate(shippedTemplate(file), 'docx');
        verdict(file, checked.tags.length > 5);
        for (const tag of checked.tags) {
          const normal = tag
            .replace(/^\{d\./u, '')
            .replace(/[:}].*$/u, '')
            .replace(/\[i\+1\]/gu, '[i]');
          verdict(
            `${file}: ${tag}`,
            offered.has(normal) || normal.startsWith('company.'),
          );
        }
        // The forms of a circular keep the head the circular lays down (print.md): no logo block, no tax code line.
        const text = (await paragraphs(file)).join('\n');
        expect(text).not.toContain('{d.letterHeadImage');
        expect(text).not.toContain('{d.company.taxId');
      }
  });
});

describe('the record of inspection of a goods receipt', () => {
  it('is a second template of the receipt in both regimes, naming only its tags', async () => {
    const receipt = purchasingDocumentTypes(undefined, undefined).find(
      (type) => type.key === 'purchaseReceipt',
    )!;
    for (const regime of ['tt99', 'tt133'] as const) {
      const file = FILES[regime][INSPECTION];
      const seed = SEED_TEMPLATES.find((item) => item.file === file)!;
      expect(seed.targetKey).toBe('purchaseReceipt');
      expect(seed.whenValue).toBeUndefined();
      expect(REGIME_SEEDS[seed.seedKey]).toBe(regime);
      const offered = tagPaths([...COMMON_TAGS, ...documentTags(receipt)]);
      const checked = await checkTemplate(shippedTemplate(file), 'docx');
      verdict(file, checked.tags.length > 5);
      for (const tag of checked.tags) {
        const normal = tag
          .replace(/^\{d\./u, '')
          .replace(/[:}].*$/u, '')
          .replace(/\[i\+1\]/gu, '[i]');
        verdict(
          `${file}: ${tag}`,
          offered.has(normal) || normal.startsWith('company.'),
        );
      }
    }
  });
});

describe("every printed word is the circular's", () => {
  for (const regime of ['tt99', 'tt133'] as const)
    for (const form of ['01-VT', '02-VT', '03-VT', '05-VT'] as const)
      it(`${regime} ${form}`, async () => {
        const circular = fixture[regime];
        const words = circular.forms[form]!;
        const lines = await paragraphs(FILES[regime][form]);
        const has = (text: string) => lines.some((line) => line.includes(text));
        verdict('Mẫu số', has(words.formLine));
        verdict('issuedLine', has(circular.issuedLine));
        verdict('title', has(words.title));
        for (const label of fixture.common.cornerLeft)
          verdict(label, has(label));
        for (const info of words.info) {
          if (info.plain) verdict(info.plain, has(info.plain));
          for (const segment of info.segments ?? [])
            verdict(segment, has(segment));
        }
        for (const member of words.members ?? [])
          verdict(member.role, has(member.role));
        for (const label of words.memberSegments ?? [])
          verdict(label, has(label));
        if (words.afterMembers)
          verdict(words.afterMembers, has(words.afterMembers));
        for (const signer of words.signers) {
          verdict(signer.title, has(signer.title));
          if (signer.extra) verdict(signer.extra, has(signer.extra));
          verdict(signer.hint, has(signer.hint));
        }
        if (words.subtitle) verdict(words.subtitle, has(words.subtitle));
        if (words.opinion) verdict(words.opinion, has(words.opinion));
        // 03 - VT has its date under the title and no total.
        if (form !== INSPECTION) {
          verdict('signed date', has(fixture.common.signedDate));
          verdict('Cộng', has(fixture.common.total));
        }
        if (form === '01-VT' || form === '02-VT')
          for (const line of fixture.common.totalLines)
            verdict(line, has(line));
        for (const text of Object.values<string>({
          ...fixture.common[form].columns,
          ...words.columns,
        }))
          verdict(text, has(text));
        for (const text of fixture.common[form].numbers as string[])
          verdict(text, lines.includes(text));
        // "Số:" is on 01 - VT, 02 - VT and, in Circular 99 only, on 05 - VT.
        const numbered = words.numberLabel !== null;
        verdict(
          'Số:',
          lines.some((line) => line.startsWith('Số:')) === numbered,
        );
        // The note under the form is Circular 99's, not Circular 133's.
        const note = lines.some((line) => line.startsWith('Ghi chú:'));
        expect(note).toBe(regime === 'tt99');
        if (regime === 'tt99')
          verdict('note', has(circular.note!.replace(/^Ghi chú: ?/u, '')));
        // The other circular's name is nowhere on the page.
        const other = regime === 'tt99' ? '133/2016' : '99/2025';
        expect(lines.some((line) => line.includes(other))).toBe(false);
      });
});
