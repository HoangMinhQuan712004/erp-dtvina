/**
 * Writes the print forms of the buying list (Bảng kê thu mua, dot-4 3.3):
 *
 *   - `bang-ke-thu-mua-02-tndn.docx`      Mẫu số 02/TNDN (Thông tư 20/2026/TT-BTC) of one sheet;
 *   - `bang-ke-thu-mua-02-tndn-gop.docx`  the same form for a month and a place of buying (every sheet, by day of buying);
 *   - `bang-ke-mua-hang-06-vt.docx` and `-133.docx`  Mẫu số 06 - VT in the words of Thông tư 99 and of Thông tư 133.
 *
 *   pnpm exec tsx scripts/print/build-buying-list-templates.ts
 *
 * The words of 02/TNDN are copied from `storage/legal-sources/mua-hang/tt20-2026.txt` lines 215-255; those of 06 - VT from the text
 * layer of Thông tư 133 (`storage/legal-sources/tt133/tt133full.txt` lines 10002-10030), which Thông tư 99 repeats word for word
 * (luat-mua-hang.md 9). The figures are `d.bl.*` (`server/print/buying-list-print.ts`); the merged form reads `d.rep.*`.
 *
 * Only these files and their lines in `server/print/shipped-templates.ts` are written: the other templates keep their bytes (the zip
 * holds a date, so building them all again would change every file).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { A4, docx, para, run, table, type Cell, type Page } from './office.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../server/print/templates');
const SHIPPED = path.join(HERE, '../../server/print/shipped-templates.ts');

const A4_LANDSCAPE: Page = {
  width: 16838,
  height: 11906,
  landscape: true,
  top: 850,
  right: 850,
  bottom: 850,
  left: 1134,
};
const contentWidth = (page: Page): number =>
  page.width - page.left - page.right;

const ISSUED_TT99 =
  '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)';
const ISSUED_TT133 =
  '(Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)';

/** "Label: value" with the value in bold; a value the sheet does not hold stays dots. */
const line = (label: string, tag: string, size: number): string =>
  para([run(label, { size }), run(` ${tag}`, { b: true, size })], {
    before: 20,
  });

// ------------------------------------------------------------ 02/TNDN

/**
 * Mẫu số 02/TNDN. `merged` prints the rows of every sheet of a month and a place under one head, and the table of all places after
 * the tables of each (the note at the foot of the form: "Doanh nghiệp lập bảng kê tổng hợp chung của các trạm").
 */
function tndn(merged: boolean): Promise<Buffer> {
  const page = A4_LANDSCAPE;
  const width = contentWidth(page);
  const size = 20;
  const w = [1250, 1650, 1850, 1400, 1250, 2000, 1200, 1000, 1400];
  w.push(width - w.reduce((sum, item) => sum + item, 0));
  // The merged form is one whole form for each place of buying and one for all of them: the sections repeat.
  const sec = 'd.rep.sections[i]';
  const root = merged ? `${sec}.rows` : 'd.bl.rows';
  const head = (content: string, extra: Partial<Cell> = {}): Cell => ({
    content,
    align: 'center',
    b: true,
    size,
    ...extra,
  });
  const cell = (tag: string, align: Cell['align'] = 'left'): Cell => ({
    content: `{${root}[i].${tag}}`,
    align,
    size,
  });
  const empty = (index: number): Cell => ({
    content: index === 0 ? `{${root}[i+1].no}` : '',
    size,
  });
  const numbers = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
  const totalTag = merged ? `{${sec}.totalText}` : '{d.bl.totalText}';
  const wordsTag = merged ? `{${sec}.totalWords}` : '{d.bl.totalWords}';
  const dateLine = merged
    ? `(Tháng {${sec}.month} năm {${sec}.year})`
    : '(Ngày {d.postingDateDay} tháng {d.postingDateMonth} năm {d.postingDateYear})';
  const placeTag = merged ? `{${sec}.place}` : '{d.bl.place}';
  const body = [
    // The first paragraph of a section: it starts a page, and carries the tag that opens the repetition.
    para(merged ? `{${sec}.form}` : 'Mẫu số: 02/TNDN', {
      align: 'right',
      run: { b: true, size },
    }).replace('<w:pPr>', merged ? '<w:pPr><w:pageBreakBefore/>' : '<w:pPr>'),
    para(
      '(Ban hành kèm theo Thông tư số 20/2026/TT-BTC của Bộ trưởng Bộ Tài chính)',
      { align: 'right', run: { i: true, size: size - 2 } },
    ),
    para('BẢNG KÊ THU MUA HÀNG HÓA, DỊCH VỤ KHÔNG CÓ HÓA ĐƠN', {
      align: 'center',
      before: 120,
      run: { b: true, size: 28 },
    }),
    para(dateLine, {
      align: 'center',
      after: 120,
      run: { i: true, size },
    }),
    line('- Tên doanh nghiệp:', '{d.company.name}', size),
    line('- Mã số thuế:', '{d.company.taxId}', size),
    line('- Địa chỉ:', '{d.company.address}', size),
    line('- Số điện thoại:', '{d.company.phone}', size),
    line('- Địa chỉ nơi tổ chức thu mua:', placeTag, size),
    para('', { after: 60 }),
    table({
      widths: w,
      grid: true,
      header: 3,
      rows: [
        [
          head('Ngày tháng năm mua hàng', { vMerge: 'restart' }),
          head('Người bán', { span: 4 }),
          head('Hàng hóa, dịch vụ mua vào', { span: 4 }),
          head('Ghi chú', { vMerge: 'restart' }),
        ],
        [
          { content: '', vMerge: 'continue' },
          head('Tên người bán'),
          head('Địa chỉ'),
          head('Số căn cước'),
          head('Số điện thoại (nếu có)'),
          head('Tên hàng hóa, dịch vụ'),
          head('Số lượng, trọng lượng'),
          head('Đơn giá'),
          head('Tổng giá thanh toán'),
          { content: '', vMerge: 'continue' },
        ],
        numbers.map((n) => head(n, { b: false })),
        [
          cell('date', 'center'),
          cell('sellerName'),
          cell('sellerAddress'),
          cell('sellerIdNumber', 'center'),
          cell('sellerPhone', 'center'),
          cell('name'),
          cell('qtyText', 'right'),
          cell('rateText', 'right'),
          cell('amountText', 'right'),
          cell('note'),
        ],
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(empty),
      ],
    }),
    para(
      [
        run('- Tổng giá trị hàng hóa, dịch vụ mua vào: ', { size }),
        run(totalTag, { b: true, size }),
        run(' (Số tiền bằng chữ: ', { size }),
        run(wordsTag, { b: true, size }),
        run(').', { size }),
      ],
      { before: 120, after: 120 },
    ),
    table({
      widths: [Math.round(width / 2), width - Math.round(width / 2)],
      rows: [
        [
          {
            content: [
              para('Người lập bảng kê', {
                align: 'center',
                run: { b: true, size },
              }),
              para('(Ký, ghi rõ họ tên)', {
                align: 'center',
                run: { i: true, size: size - 2 },
              }),
              para('', { before: 600 }),
              para(merged ? '' : '{d.bl.buyerName}', {
                align: 'center',
                run: { b: true, size },
              }),
            ],
            vAlign: 'top',
          },
          {
            content: [
              para('Ngày …. tháng …. năm...', {
                align: 'center',
                run: { i: true, size },
              }),
              para('Người đại diện hoặc người được ủy quyền của doanh nghiệp', {
                align: 'center',
                run: { b: true, size },
              }),
              para('(Ký tên, đóng dấu)', {
                align: 'center',
                run: { i: true, size: size - 2 },
              }),
              para('', { before: 480 }),
              para(merged ? '' : '{d.bl.signerName}', {
                align: 'center',
                run: { b: true, size },
              }),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    para('Ghi chú:', { before: 160, run: { b: true, size: size - 2 } }),
    para(
      '- Căn cứ vào số thực tế các hàng hóa, dịch vụ mà doanh nghiệp mua của người bán không có hóa đơn, lập bảng kê khai theo thứ tự thời gian mua, doanh nghiệp ghi đầy đủ các chỉ tiêu trên bảng kê, tổng hợp bảng kê hàng tháng.',
      { run: { i: true, size: size - 2 } },
    ),
    para(
      '- Đối với doanh nghiệp có tổ chức các trạm thu mua ở nhiều nơi thì từng trạm thu mua phải lập từng bảng kê riêng. Doanh nghiệp lập bảng kê tổng hợp chung của các trạm.',
      { run: { i: true, size: size - 2 } },
    ),
    // The tag that closes the repetition: this paragraph is not printed.
    ...(merged ? [para('{d.rep.sections[i+1].form}')] : []),
  ];
  return docx(body, page, 22);
}

// ------------------------------------------------------------ 06 - VT

/** Mẫu số 06 - VT, in the words of the text layer of Thông tư 133 (Thông tư 99 prints the same). */
function vt06(regime: 'tt99' | 'tt133'): Promise<Buffer> {
  const page = A4;
  const width = contentWidth(page);
  const size = 22;
  const small = 20;
  const w = [560, 0, 2000, 900, 1000, 1200, 1500];
  w[1] = width - w.reduce((sum, item) => sum + item, 0);
  const head = (content: string): Cell => ({
    content,
    align: 'center',
    b: true,
    size: small,
  });
  const mid = (content: string): Cell => ({
    content,
    align: 'center',
    size: small,
  });
  const cell = (tag: string, align: Cell['align'] = 'left'): Cell => ({
    content: `{d.bl.rows[i].${tag}}`,
    align,
    size: small,
  });
  const empty = (index: number): Cell => ({
    content: index === 0 ? '{d.bl.rows[i+1].no}' : '',
    size: small,
  });
  const left = Math.round(width * 0.5);
  const body = [
    table({
      widths: [left, width - left],
      rows: [
        [
          {
            content: [
              line('Đơn vị:', '{d.company.name}', size),
              para('Bộ phận:...................', {
                before: 40,
                run: { b: true, size },
              }),
            ],
            vAlign: 'top',
          },
          {
            content: [
              para('Mẫu số 06 - VT', {
                align: 'center',
                run: { b: true, size: size + 2 },
              }),
              para(regime === 'tt99' ? ISSUED_TT99 : ISSUED_TT133, {
                align: 'center',
                run: { i: true, size: small - 2 },
              }),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    para('BẢNG KÊ MUA HÀNG', {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    para(
      'Ngày {d.postingDateDay} tháng {d.postingDateMonth} năm {d.postingDateYear}',
      {
        align: 'center',
        run: { i: true, size },
      },
    ),
    table({
      widths: [width - 3000, 3000],
      rows: [
        [
          { content: '' },
          {
            content: [
              para('Quyển số:...............', { run: { size } }),
              para('Số: {d.number}', { run: { size } }),
              para('Nợ: {d.bl.debit}', { run: { size } }),
              para('Có: {d.bl.credit}', { run: { size } }),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    line('- Họ và tên người mua:', '{d.bl.buyerName}', size),
    para(
      '- Bộ phận (phòng, ban):..................................................',
      {
        before: 20,
        after: 100,
        run: { size },
      },
    ),
    table({
      widths: w,
      grid: true,
      header: 2,
      rows: [
        [
          head('STT'),
          head('Tên, quy cách, phẩm chất hàng hóa (vật tư, công cụ...)'),
          head('Địa chỉ mua hàng'),
          head('Đơn vị tính'),
          head('Số lượng'),
          head('Đơn giá'),
          head('Thành tiền'),
        ],
        ['A', 'B', 'C', 'D', '1', '2', '3'].map(mid),
        [
          cell('no', 'center'),
          cell('name'),
          cell('address'),
          cell('uom', 'center'),
          cell('qtyText', 'right'),
          cell('rateText', 'right'),
          cell('amountText', 'right'),
        ],
        [0, 1, 2, 3, 4, 5, 6].map(empty),
        [
          { content: 'Cộng', align: 'center', b: true, size: small, span: 3 },
          mid('x'),
          mid('x'),
          mid('x'),
          {
            content: '{d.bl.totalText}',
            align: 'right',
            b: true,
            size: small,
          },
        ],
      ],
    }),
    para(
      [
        run('Tổng số tiền (Viết bằng chữ): ', { size }),
        run('{d.bl.totalWords}', { b: true, size }),
      ],
      { before: 120 },
    ),
    para([run('* Ghi chú: ', { size }), run('{d.bl.note}', { size })], {
      before: 40,
      after: 200,
    }),
    table({
      widths: [
        Math.floor(width / 3),
        Math.floor(width / 3),
        width - 2 * Math.floor(width / 3),
      ],
      rows: [
        ['Người mua', 'Kế toán trưởng', 'Người duyệt mua'].map(
          (title): Cell => ({
            content: [
              para(title, { align: 'center', run: { b: true, size } }),
              para('(Ký, họ tên)', {
                align: 'center',
                run: { i: true, size: small },
              }),
            ],
            vAlign: 'top',
          }),
        ),
      ],
      rowHeight: 1400,
    }),
  ];
  return docx(body, page, 22);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'bang-ke-thu-mua-02-tndn.docx': await tndn(false),
    'bang-ke-thu-mua-02-tndn-gop.docx': await tndn(true),
    'bang-ke-mua-hang-06-vt.docx': await vt06('tt99'),
    'bang-ke-mua-hang-06-vt-133.docx': await vt06('tt133'),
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
