// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { BuyingJournal } from '../../server/accounting/reports/buying-journal.js';
import {
  JOURNAL_TARGETS,
  journalData,
  journalTags,
} from '../../server/print/buying-journal-data.js';
import { reportTarget, reportTags } from '../../server/print/report-data.js';
import { CarboneRenderer } from '../../server/print/renderer.js';
import { templatesDirectory } from '../../server/print/seeds.js';

/**
 * The purchase journal on its form (S03a3-DN of Thông tư 99, S03a3-DNN of Thông tư 133): both templates print the form's words and
 * every tag in them is one the server fills; two pages of data print two sheets with the carried totals and one row for each
 * other account of a voucher.
 */
const FILES: Record<string, string> = {
  'tt99.s03a3dn': 'so-nhat-ky-mua-hang-s03a3-dn.docx',
  'tt133.s03a3dnn': 'so-nhat-ky-mua-hang-s03a3-dnn.docx',
};

const totals = (
  goods: number,
  materials: number,
  other: number,
  payable: number,
) => ({
  goods,
  materials,
  other,
  payable,
});
const line = (id: string, number: string, others: number[]) => ({
  id,
  postingDate: '2026-12-05',
  voucherNumber: number,
  voucherDate: '2026-12-04',
  remarks: `Mua hàng ${number}`,
  goods: 1_000_000,
  materials: 0,
  others: others.map((amount, index) => ({ account: `133${index}`, amount })),
  otherTotal: others.reduce((sum, amount) => sum + amount, 0),
  payable: 1_080_000,
});
const source = {
  form: { code: 'S03a3-DN', signer: 'bookkeeper' },
  companyCurrency: 'VND',
  total: { ...totals(2_000_000, 0, 160_000, 2_160_000), lines: 2 },
  pageCount: 2,
  page: null,
  pages: [
    {
      number: 1,
      carriedIn: null,
      lines: [line('a', 'HDM-1', [80_000, 5_000])],
      carriedOut: totals(1_000_000, 0, 85_000, 1_080_000),
    },
    {
      number: 2,
      carriedIn: totals(1_000_000, 0, 85_000, 1_080_000),
      lines: [line('b', 'HDM-2', [75_000])],
      carriedOut: totals(2_000_000, 0, 160_000, 2_160_000),
    },
  ],
} as unknown as BuyingJournal;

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
  root = await mkdtemp(path.join(tmpdir(), 'journal-print-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('the purchase journal print', () => {
  it('is a report target for each regime and names every tag it fills', () => {
    for (const target of JOURNAL_TARGETS) {
      expect(reportTarget(target.key)?.kind).toBe('journal');
      expect(reportTags(target.key).map((tag) => tag.tag)).toEqual(
        journalTags().map((tag) => tag.tag),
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
        ...journalTags().map((tag) => tag.tag),
        '{d.company.name}',
        '{d.company.address}',
      ]);
      expect(used.length).toBeGreaterThan(10);
      for (const tag of used)
        expect(known.has(tag) || known.has(tag.replace('.no}', '.no}'))).toBe(
          true,
        );
      expect(key).toBe(JOURNAL_TARGETS.find((t) => t.key === key)?.key);
    },
  );

  it.each(Object.entries(FILES))(
    'prints %s with the form words, a sheet for each page and a row for each other account',
    async (key, file) => {
      const renderer = new CarboneRenderer({ tempRoot: root });
      const out = await renderer.render({
        format: 'docx',
        template: await readFile(path.join(templatesDirectory(), file)),
        output: 'document',
        data: {
          ...journalData(source, { from: '2026-12-01', to: '2026-12-31' }),
          company: { name: 'Công ty An Phát', address: 'Đồng Tháp' },
        },
      });
      const text = await textOf(out.bytes);
      expect(text).toContain(key === 'tt99.s03a3dn' ? 'S03a3-DN' : 'S03a3-DNN');
      // Each sheet is the whole form: its own head, title, foot and signatures.
      expect(text.match(/SỔ NHẬT KÝ MUA HÀNG/gu)).toHaveLength(2);
      expect(text.match(/Mẫu số S03a3/gu)).toHaveLength(2);
      expect(text.match(/Kế toán trưởng/gu)).toHaveLength(2);
      expect(text).toContain('Số trang trước chuyển sang');
      expect(text.match(/Cộng chuyển sang trang sau/gu)).toHaveLength(2);
      expect(text).toContain('Năm 2026');
      expect(text).toContain('Sổ này có 02 trang');
      expect(text).toContain('HDM-1');
      expect(text).toContain('HDM-2');
      // The voucher of two other accounts takes two rows; the foot of page 2 is the whole period.
      expect(text).toContain('1331');
      expect(text).toContain('2.160.000');
      expect(text).toContain(
        key === 'tt99.s03a3dn' ? 'Người ghi sổ' : 'Người lập biểu',
      );
      expect(text).not.toMatch(/\{d\./u);
    },
    60_000,
  );
});
