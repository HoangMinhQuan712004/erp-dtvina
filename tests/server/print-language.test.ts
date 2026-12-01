// @vitest-environment node
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { createAppTest } from '@nocobase/app-testing/server';
import { describe, expect, it } from 'vitest';

import { englishWords, wordsText } from '../../server/print/format.js';
import {
  printLanguage,
  resolvePrintLanguage,
} from '../../server/print/language.js';
import { CarboneRenderer } from '../../server/print/renderer.js';
import { SEED_TEMPLATES, shippedTemplate } from '../../server/print/seeds.js';
import { printServiceToken } from '../../server/print/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { print as enPrint } from '../../client/locales/print/en-US.js';
import { print as viPrint } from '../../client/locales/print/vi-VN.js';
import { print as zhPrint } from '../../client/locales/print/zh-CN.js';

/**
 * Printing in a language (`.agents/rules/print.md`, "Ngôn ngữ in"): Frappe's order of choosing the language, the labels of a
 * shipped template in the language asked for, the Ministry's forms always in Vietnamese, and a new release replacing a template
 * that was never edited while leaving an edited one alone.
 */

const run = promisify(execFile);
const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** The text of a PDF as `pdftotext` reads it. */
async function pdfText(bytes: Buffer): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'erp2-lang-'));
  try {
    const file = path.join(directory, 'print.pdf');
    await writeFile(file, bytes);
    const { stdout } = await run('pdftotext', ['-layout', file, '-']);
    return stdout;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const invoice = {
  number: 'ACC-SINV-2026-00001',
  invoiceTitle: 'SALES INVOICE',
  company: { name: 'Minh An Trading', address: '1 Hang Bai', taxId: '0101234567' },
  customerName: 'Sunrise Imports',
  taxId: '0312345678',
  addressDisplay: '5 Nguyen Hue',
  postingDate: '01/12/2026',
  postingDateDay: '01',
  postingDateMonth: '12',
  postingDateYear: '2026',
  items: [
    {
      no: 1,
      itemName: 'Notebook',
      uom: { name: 'Nos' },
      qtyText: '2',
      rateText: '1.000',
      amountText: '2.000',
    },
  ],
  netTotalText: '2.000',
  totalTaxesAndChargesText: '200',
  grandTotalText: '2.200',
  grandTotalWords: 'VND Two thousand two hundred only',
};

describe('the language of a print', () => {
  it('reads a language code as one of the three the application has words for', () => {
    expect(printLanguage('en')).toBe('en-US');
    expect(printLanguage('language-vi')).toBe('vi-VN');
    expect(printLanguage('zh')).toBe('zh-CN');
    expect(printLanguage('zh-TW')).toBeNull();
    expect(printLanguage('fr')).toBeNull();
    expect(printLanguage(undefined)).toBeNull();
  });

  it('takes the first the order names: document, template, person, then Vietnamese', () => {
    expect(resolvePrintLanguage('en', 'zh-CN', 'vi-VN')).toBe('en-US');
    expect(resolvePrintLanguage(null, 'zh-CN', 'en-US')).toBe('zh-CN');
    expect(resolvePrintLanguage('fr', null, 'en-US')).toBe('en-US');
    expect(resolvePrintLanguage(null, null, undefined)).toBe('vi-VN');
  });

  it('writes an amount in English words and leaves other languages without', () => {
    expect(englishWords(1250000)).toBe('one million two hundred fifty thousand');
    expect(wordsText(1200000, 'VND', 'en-US')).toBe('VND One million two hundred thousand only');
    expect(wordsText(1200000, 'VND', 'vi-VN')).toBe('Một triệu hai trăm nghìn đồng chẵn');
    expect(wordsText(1200000, 'VND', 'zh-CN')).toBe('');
  });

  it('has the same words in the three languages for every label the templates use', () => {
    const keys = Object.keys(enPrint.sheet).sort();
    expect(Object.keys(viPrint.sheet).sort()).toEqual(keys);
    expect(Object.keys(zhPrint.sheet).sort()).toEqual(keys);
  });
});

describe('a shipped template in a language', () => {
  const renderer = new CarboneRenderer();
  const print = async (file: string, language: 'en-US' | 'vi-VN' | 'zh-CN', data: Record<string, unknown>) =>
    pdfText(
      (
        await renderer.render({
          format: 'docx',
          template: shippedTemplate(file),
          data,
          output: 'pdf',
          language,
        })
      ).bytes,
    );

  it('prints an invoice with English labels and with Vietnamese ones', async () => {
    const english = await print('hoa-don-ban.docx', 'en-US', invoice);
    expect(english).toContain('Customer');
    expect(english).toContain('Goods or services');
    expect(english).toContain('Grand total');
    expect(english).toContain('Date: 01/12/2026');
    expect(english).toContain('Amount in words');
    expect(english).not.toContain('Khách hàng');
    const vietnamese = await print('hoa-don-ban.docx', 'vi-VN', {
      ...invoice,
      grandTotalWords: 'Hai nghìn hai trăm đồng chẵn',
    });
    expect(vietnamese).toContain('Khách hàng');
    expect(vietnamese).toContain('Tên hàng hoá, dịch vụ');
    expect(vietnamese).toContain('Ngày 01 tháng 12 năm 2026');
    expect(vietnamese).not.toContain('Grand total');
  }, 120_000);

  it('hides the amount in words where the language has none', async () => {
    const chinese = await print('hoa-don-ban.docx', 'zh-CN', { ...invoice, grandTotalWords: '' });
    expect(chinese).toContain('客户');
    expect(chinese).not.toContain('大写金额');
  }, 120_000);

  it('keeps the Ministry\'s forms in Vietnamese whatever the language asked for', async () => {
    const receipt = await print('phieu-thu-01-tt.docx', 'en-US', {
      number: 'PT-1',
      company: { name: 'Minh An' },
      postingDateDay: '01',
      postingDateMonth: '12',
      postingDateYear: '2026',
    });
    expect(receipt).toContain('PHIẾU THU');
    expect(receipt).toContain('Họ và tên người nộp tiền');
    expect(receipt).not.toContain('Receipt');
  }, 120_000);
});

describe('a shipped template carries no Vietnamese in a marker that has a word', () => {
  it('names only `{t(...)}` keys the three languages have', async () => {
    const { sheetTranslations } = await import('../../server/print/sheet-words.js');
    const words = sheetTranslations();
    for (const seed of SEED_TEMPLATES) {
      const bytes = shippedTemplate(seed.file);
      const text = (await (await import('jszip')).default.loadAsync(bytes))
        .file('word/document.xml')!
        .async('string');
      for (const match of (await text).matchAll(/\{t\(([^)]+)\)\}/gu))
        for (const language of ['en', 'vi', 'zh'])
          expect(words[language]?.[match[1]!], `${seed.file}: ${match[1]} in ${language}`).toBeTruthy();
    }
  });
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

describe('a new release of a shipped template', () => {
  test('replaces one nobody edited, keeps the old revision, and leaves an edited one as it is', async ({ app }) => {
    const service = app.container.resolve(printServiceToken) as any;
    await service.seed();
    const connection = service.connection();
    const read = async (id: string) =>
      connection.query
        .selectFrom('printTemplates')
        .select(['id', 'seedHash', 'currentRevisionId'])
        .where('id', '=', id)
        .executeTakeFirst();
    const revisions = async (id: string) =>
      (await connection.query
        .selectFrom('printTemplateRevisions')
        .select(['revision', 'sha256'])
        .where('templateId', '=', id)
        .orderBy('revision')
        .execute()) as { revision: number; sha256: string }[];

    const unedited = 'seed-salesInvoice.internal';
    const edited = 'seed-purchaseInvoice.internal';
    const shipped = (file: string) => sha(shippedTemplate(file));
    // A fresh install: the hash issued is the hash of the file in use.
    expect((await read(unedited))!.seedHash).toBe(shipped('hoa-don-ban.docx'));
    expect((await revisions(unedited)).length).toBe(1);

    // The previous release issued another file: both templates' first revision and issued hash are that older file.
    const older = sha(Buffer.from('an older release'));
    for (const id of [unedited, edited]) {
      await connection.query.updateTable('printTemplates').set({ seedHash: older }).where('id', '=', id).execute();
      await connection.query
        .updateTable('printTemplateRevisions')
        .set({ sha256: older })
        .where('templateId', '=', id)
        .execute();
    }
    // The accountant of the second one uploaded their own file (a revision with another hash is the one in use).
    await connection.query
      .updateTable('printTemplateRevisions')
      .set({ sha256: sha(Buffer.from('their own file')) })
      .where('templateId', '=', edited)
      .execute();

    // The new release starts: its first seeding, twice at once (two processes) and again (no extra work).
    service.seeded = undefined;
    await Promise.all([service.seedNow(), service.seedNow()]);
    await service.seedNow();

    const after = await revisions(unedited);
    expect(after.map((row) => row.revision)).toEqual([1, 2]);
    expect(after[1]!.sha256).toBe(shipped('hoa-don-ban.docx'));
    expect((await read(unedited))!.seedHash).toBe(shipped('hoa-don-ban.docx'));
    expect((await read(unedited))!.currentRevisionId).toBe(`${unedited}-2`);
    const stored = await connection.query
      .selectFrom('printTemplateRevisions')
      .select(['fileKey'])
      .where('id', '=', `${unedited}-2`)
      .executeTakeFirst();
    expect(sha(await service.deps.disk().getBytes(stored.fileKey))).toBe(shipped('hoa-don-ban.docx'));

    // The edited one is theirs: no new revision, the hash they were issued stays.
    expect((await revisions(edited)).length).toBe(1);
    expect((await read(edited))!.seedHash).toBe(older);
    expect((await read(edited))!.currentRevisionId).toBe(`${edited}-1`);
    void readFile;
  }, 180_000);
});
