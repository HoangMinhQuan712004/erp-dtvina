/**
 * Writes the purchase journal on its form, in the words of each circular (docs/design/mua-hang/luat-mua-hang.md 9):
 *
 *   - `so-nhat-ky-mua-hang-s03a3-dn.docx`   Mẫu số S03a3-DN (Thông tư 99/2025/TT-BTC), signed by the one who keeps the book;
 *   - `so-nhat-ky-mua-hang-s03a3-dnn.docx`  Mẫu số S03a3-DNN (Thông tư 133/2016/TT-BTC), signed by the one who made the sheet.
 *
 *   pnpm exec tsx scripts/print/build-buying-journal-templates.ts
 *
 * The figures are `d.jn.*` (`server/print/buying-journal-data.ts`): the sheets repeat (one for each page of 25 lines, "Số trang
 * trước chuyển sang" at the head and "Cộng chuyển sang trang sau" at the foot), the lines repeat inside a sheet. Only these two
 * files and their lines in `server/print/shipped-templates.ts` are written: the other templates keep their bytes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { docx, para, table, type Cell, type Page } from './office.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../server/print/templates');
const SHIPPED = path.join(HERE, '../../server/print/shipped-templates.ts');

const LANDSCAPE: Page = {
  width: 16838,
  height: 11906,
  landscape: true,
  top: 850,
  right: 850,
  bottom: 850,
  left: 1134,
};

const ISSUED = {
  tt99: [
    '(Kèm theo Thông tư số 99/2025/TT-BTC',
    'ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)',
  ],
  tt133: [
    '(Ban hành theo Thông tư số 133/2016/TT-BTC',
    'ngày 26/8/2016 của Bộ Tài chính)',
  ],
} as const;
const SIGNER = { tt99: 'Người ghi sổ', tt133: 'Người lập biểu' } as const;
const CODE = { tt99: 'S03a3-DN', tt133: 'S03a3-DNN' } as const;

function journal(regime: 'tt99' | 'tt133'): Promise<Buffer> {
  const page = LANDSCAPE;
  const width = page.width - page.left - page.right;
  const size = 20;
  const w = [1300, 1500, 1300, 3400, 1700, 1700, 1100, 1700];
  w.push(width - w.reduce((sum, item) => sum + item, 0));
  const pg = 'd.jn.pages[i]';
  const head = (content: string, extra: Partial<Cell> = {}): Cell => ({
    content,
    align: 'center',
    b: true,
    size,
    ...extra,
  });
  const cont = (): Cell => ({ content: '', vMerge: 'continue' });
  const cell = (tag: string, align: Cell['align'] = 'left'): Cell => ({
    content: `{${pg}.rows[i].${tag}}`,
    align,
    size,
  });
  const carry = (label: string, side: 'carriedIn' | 'carriedOut'): Cell[] => [
    { content: '', size },
    { content: '', size },
    { content: '', size },
    { content: label, size, b: false },
    ...['goodsText', 'materialsText'].map((field): Cell => ({
      content: `{${pg}.${side}.${field}}`,
      align: 'right',
      size,
    })),
    { content: '', size },
    { content: `{${pg}.${side}.otherText}`, align: 'right', size },
    { content: `{${pg}.${side}.payableText}`, align: 'right', size },
  ];
  const body = [
    // The first paragraph of a sheet starts a page and carries the tag that opens the repetition.
    para('Đơn vị: {d.company.name}{d.jn.pages[i].marker}', {
      run: { b: true, size },
    }).replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>'),
    para('Địa chỉ: {d.company.address}', { run: { b: true, size } }),
    para(`Mẫu số ${CODE[regime]}`, {
      align: 'right',
      before: 0,
      run: { b: true, size },
    }),
    ...ISSUED[regime].map((text) =>
      para(text, { align: 'right', run: { i: true, size: size - 2 } }),
    ),
    para('SỔ NHẬT KÝ MUA HÀNG', {
      align: 'center',
      before: 120,
      run: { b: true, size: 28 },
    }),
    para('Năm {d.jn.yearText}', {
      align: 'center',
      after: 120,
      run: { b: true, size },
    }),
    table({
      widths: w,
      grid: true,
      header: 4,
      rows: [
        [
          head('Ngày, tháng ghi sổ', { vMerge: 'restart' }),
          head('Chứng từ', { span: 2 }),
          head('Diễn giải', { vMerge: 'restart' }),
          head('Tài khoản ghi Nợ', { span: 4 }),
          head('Phải trả người bán (ghi Có)', { vMerge: 'restart' }),
        ],
        [
          cont(),
          head('Số hiệu', { vMerge: 'restart' }),
          head('Ngày tháng', { vMerge: 'restart' }),
          cont(),
          head('Hàng hoá', { vMerge: 'restart' }),
          head('Nguyên liệu, vật liệu', { vMerge: 'restart' }),
          head('Tài khoản khác', { span: 2 }),
          cont(),
        ],
        [
          cont(),
          cont(),
          cont(),
          cont(),
          cont(),
          cont(),
          head('Số hiệu'),
          head('Số tiền'),
          cont(),
        ],
        ['A', 'B', 'C', 'D', '1', '2', 'E', '3', '4'].map((n) =>
          head(n, { b: false }),
        ),
        carry('Số trang trước chuyển sang', 'carriedIn'),
        [
          cell('dateText', 'center'),
          cell('number', 'center'),
          cell('voucherDateText', 'center'),
          cell('remarks'),
          cell('goodsText', 'right'),
          cell('materialsText', 'right'),
          cell('account', 'center'),
          cell('otherText', 'right'),
          cell('payableText', 'right'),
        ],
        // The row that closes the repetition of the lines: it is not printed.
        [0, 1, 2, 3, 4, 5, 6, 7, 8].map((index): Cell => ({
          content: index === 0 ? `{${pg}.rows[i+1].dateText}` : '',
          size,
        })),
        carry('Cộng chuyển sang trang sau', 'carriedOut'),
      ],
    }),
    para(
      '- Sổ này có {d.jn.pageCountText} trang, đánh số từ trang số 01 đến trang {d.jn.pageCountText}.',
      { before: 120, run: { size } },
    ),
    para('- Ngày mở sổ: {d.jn.openedText}', { run: { size } }),
    para('Ngày..... tháng.... năm .......', {
      align: 'right',
      run: { i: true, size },
    }),
    table({
      widths: [
        Math.round(width / 3),
        Math.round(width / 3),
        width - 2 * Math.round(width / 3),
      ],
      rows: [
        [SIGNER[regime], 'Kế toán trưởng', 'Người đại diện theo pháp luật'].map(
          (title, index): Cell => ({
            content: [
              para(title, { align: 'center', run: { b: true, size } }),
              para(index === 2 ? '(Ký, họ tên, đóng dấu)' : '(Ký, họ tên)', {
                align: 'center',
                run: { i: true, size: size - 2 },
              }),
            ],
            vAlign: 'top',
          }),
        ),
      ],
    }),
    para('Trang {d.jn.pages[i].no}/{d.jn.pages[i].countText}', {
      align: 'right',
      run: { size: size - 4 },
    }),
    // The tag that closes the repetition of the sheets: this paragraph is not printed.
    para('{d.jn.pages[i+1].no}'),
  ];
  return docx(body, page, 22);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'so-nhat-ky-mua-hang-s03a3-dn.docx': await journal('tt99'),
    'so-nhat-ky-mua-hang-s03a3-dnn.docx': await journal('tt133'),
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(OUT, name), content);
    console.log(name, content.length);
  }
  // Put them into `shipped-templates.ts` and leave every other line as it is.
  const source = readFileSync(SHIPPED, 'utf8').split('\n');
  const mine = new Set(Object.keys(files));
  const kept = source.filter((row) => {
    const name = /^ {2}'([^']+\.docx)':/u.exec(row)?.[1];
    return !(name && mine.has(name));
  });
  const end = kept.lastIndexOf('};');
  kept.splice(
    end,
    0,
    ...Object.entries(files).map(
      ([name, content]) => `  '${name}': '${content.toString('base64')}',`,
    ),
  );
  writeFileSync(SHIPPED, kept.join('\n'));
}

await main();
