// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { FxBook } from '../../server/accounting/reports/fx-books.js';
import {
  FX_BOOK_TARGETS,
  fxBookData,
  fxBookTags,
} from '../../server/print/fx-book-data.js';
import { reportTarget, reportTags } from '../../server/print/report-data.js';
import { CarboneRenderer } from '../../server/print/renderer.js';
import { templatesDirectory } from '../../server/print/seeds.js';

/**
 * The books of settlements in a foreign currency on their forms (S32-DN and S33-DN of Thông tư 99, S13-DNN and S14-DNN of Thông tư
 * 133): each template prints the form's own words (read from the scanned page 532, 533 of Thông tư 99 and tt133full.txt, lines
 * 13087-13160), every tag in it is one the server fills, and two books print two sheets, each with its own head, "x" cells and signatures.
 */
const FILES: Record<string, string> = {
  'tt99.s32dn': 'so-chi-tiet-thanh-toan-ngoai-te-s32-dn.docx',
  'tt99.s33dn': 'so-theo-doi-thanh-toan-ngoai-te-s33-dn.docx',
  'tt133.s13dnn': 'so-chi-tiet-thanh-toan-ngoai-te-s13-dnn.docx',
  'tt133.s14dnn': 'so-theo-doi-thanh-toan-ngoai-te-s14-dnn.docx',
};

const book = (party: string, rate: number): FxBook => ({
  account: 'a131',
  accountNumber: '131',
  accountName: 'Phải thu của khách hàng',
  partyType: 'customer',
  party: party.toLowerCase(),
  partyName: party,
  currency: 'USD',
  opening: { fx: 500, base: 12_000_000 },
  lines: [
    {
      id: `${party}-1`,
      postingDate: '2026-12-05',
      voucherType: 'salesInvoice',
      voucherNo: 'x',
      voucherNumber: 'HDB-2026-00001',
      voucherDate: '2026-12-04',
      remarks: '',
      counter: '511',
      rate,
      discountDate: '2026-12-20',
      debitFx: 1000,
      debit: 1000 * rate,
      creditFx: 0,
      credit: 0,
      balance: { fx: 1500, base: 12_000_000 + 1000 * rate },
    },
  ],
  total: { debitFx: 1000, debit: 1000 * rate, creditFx: 0, credit: 0 },
  closing: { fx: 1500, base: 12_000_000 + 1000 * rate },
});

const textOf = async (bytes: Uint8Array): Promise<string> => {
  const xml = await (
    await JSZip.loadAsync(bytes)
  )
    .file('word/document.xml')!
    .async('string');
  return xml
    .replace(/<\/w:p>/gu, '\n')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ');
};

let root = '';
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'fx-book-print-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('the books in a foreign currency print', () => {
  it('is a report target for each form and names every tag it fills', () => {
    expect(FX_BOOK_TARGETS.map((target) => target.key)).toEqual(
      Object.keys(FILES),
    );
    for (const target of FX_BOOK_TARGETS) {
      expect(reportTarget(target.key)?.kind).toBe('fxBook');
      expect(reportTags(target.key).map((tag) => tag.tag)).toEqual(
        fxBookTags(target.key).map((tag) => tag.tag),
      );
    }
  });

  it.each(Object.entries(FILES))(
    'the template of %s holds only tags the server fills',
    (key, file) => {
      const xml = execFileSync(
        'unzip',
        ['-p', path.join(templatesDirectory(), file), 'word/document.xml'],
        { maxBuffer: 16 * 1024 * 1024 },
      ).toString('utf8');
      const used = [
        ...xml.replace(/<[^>]+>/gu, '').matchAll(/\{d\.[^}]+\}/gu),
      ].map((match) => match[0].replace(/\[i\+1\]/u, '[i]'));
      const known = new Set([
        ...fxBookTags(key).map((tag) => tag.tag),
        '{d.company.name}',
        '{d.company.address}',
      ]);
      expect(used.length).toBeGreaterThan(10);
      for (const tag of used) expect(known.has(tag)).toBe(true);
    },
  );

  it.each(Object.entries(FILES))(
    'prints %s on its form, a sheet for each book, with the rows of the Excel form',
    async (key, file) => {
      const target = FX_BOOK_TARGETS.find((item) => item.key === key)!;
      const renderer = new CarboneRenderer({ tempRoot: root });
      const out = await renderer.render({
        format: 'docx',
        template: await readFile(path.join(templatesDirectory(), file)),
        output: 'document',
        data: {
          ...fxBookData(
            target,
            [book('Công ty Alpha', 25_000), book('Công ty Beta', 25_500)],
            { currency: 'VND' },
          ),
          company: { name: 'Công ty An Phát', address: 'Đồng Tháp' },
        },
      });
      const text = await textOf(out.bytes);
      const code = key
        .split('.')[1]!
        .toUpperCase()
        .replace(/(DNN?)$/u, '-$1');
      expect(text.match(new RegExp(`Mẫu số ${code}`, 'gu'))).toHaveLength(2);
      expect(text).toContain(
        target.kind === 'party'
          ? 'SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI MUA (NGƯỜI BÁN) BẰNG NGOẠI TỆ'
          : 'SỔ THEO DÕI THANH TOÁN BẰNG NGOẠI TỆ',
      );
      for (const word of [
        'Ngày, tháng ghi sổ',
        'Chứng từ',
        'Diễn giải',
        'TK đối ứng',
        'Tỷ giá hối đoái',
        'Số phát sinh',
        'Số dư',
        'Ngoại tệ',
        'Quy ra VNĐ',
        '- Số dư đầu kỳ',
        '- Cộng số phát sinh',
        '- Số dư cuối kỳ',
        'Sổ này có ... trang, đánh số từ trang 01 đến trang ...',
        'Ngày mở sổ: ...',
      ])
        expect(text).toContain(word);
      // The column that only the book of 131 and 331 has.
      expect(text.includes('Thời hạn được chiết khấu')).toBe(
        target.kind === 'party',
      );
      expect(text).toContain(
        target.regime === 'tt99' ? 'Người ghi sổ' : 'Người lập biểu',
      );
      expect(text.includes('Ghi chú: Đối với trường hợp thuê dịch vụ')).toBe(
        target.regime === 'tt133',
      );
      // Both books: their own party, the voucher with the word of its kind in place of empty words, the rate and the figures.
      expect(text).toContain('Công ty Alpha');
      expect(text).toContain('Công ty Beta');
      expect(text.match(/Hoá đơn bán hàng HDB-2026-00001/gu)).toHaveLength(2);
      expect(text).toContain('25.000');
      expect(text).toContain('25.500');
      expect(text).toContain('25.500.000');
      expect(text).not.toMatch(/\{d\./u);
    },
    60_000,
  );

  it('prints the blank form when no book has a line in the period', async () => {
    const target = FX_BOOK_TARGETS[0]!;
    const renderer = new CarboneRenderer({ tempRoot: root });
    const out = await renderer.render({
      format: 'docx',
      template: await readFile(
        path.join(templatesDirectory(), FILES[target.key]!),
      ),
      output: 'document',
      data: {
        ...fxBookData(target, [], { currency: 'VND' }),
        company: { name: 'Công ty An Phát', address: '' },
      },
    });
    const text = await textOf(out.bytes);
    expect(text.match(/Mẫu số S32-DN/gu)).toHaveLength(1);
    expect(text).toContain('Tài khoản: ……………………');
    expect(text).toContain('- Số dư cuối kỳ');
  }, 60_000);
});
