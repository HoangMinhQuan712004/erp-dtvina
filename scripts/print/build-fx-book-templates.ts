/**
 * Writes the books of settlements in a foreign currency on their forms, in the words of each circular (docs/design/ngoai-te-dac-ta.md
 * 4.3, checked word for word against the scanned pages 532 and 533 of Thông tư 99 and tt133full.txt lines 13087-13160):
 *
 *   - `so-chi-tiet-thanh-toan-ngoai-te-s32-dn.docx`   Mẫu số S32-DN  (TT99, TK 131, 331, with "Thời hạn được chiết khấu");
 *   - `so-theo-doi-thanh-toan-ngoai-te-s33-dn.docx`   Mẫu số S33-DN  (TT99, TK 136, 138, 141, 244, 334, 336, 338, 344);
 *   - `so-chi-tiet-thanh-toan-ngoai-te-s13-dnn.docx`  Mẫu số S13-DNN (TT133, TK 131, 331, with the note on hired accounting);
 *   - `so-theo-doi-thanh-toan-ngoai-te-s14-dnn.docx`  Mẫu số S14-DNN (TT133, TK 136, 138, 141, 334, 336, 338, with the note).
 *
 *   pnpm exec tsx scripts/print/build-fx-book-templates.ts
 *
 * The figures are `d.fx.*` (`server/print/fx-book-data.ts`): one sheet for each book (account, party, currency) that starts a page,
 * the lines repeat inside it and its headings repeat on every page. Only these four files and their lines in
 * `server/print/shipped-templates.ts` are written: the other templates keep their bytes.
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
const PARTY_TITLE =
  'SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI MUA (NGƯỜI BÁN) BẰNG NGOẠI TỆ';
const PAYMENT_TITLE = 'SỔ THEO DÕI THANH TOÁN BẰNG NGOẠI TỆ';
const TT133_NOTE =
  'Ghi chú: Đối với trường hợp thuê dịch vụ làm kế toán, làm kế toán trưởng thì phải ghi rõ số Giấy chứng nhận đăng ký hành nghề dịch vụ kế toán, tên đơn vị cung cấp dịch vụ kế toán.';

interface Form {
  readonly file: string;
  readonly regime: 'tt99' | 'tt133';
  readonly code: string;
  readonly title: string;
  readonly usedFor: string;
  readonly discount: boolean;
  readonly preparer: string;
  readonly note: boolean;
}

const FORMS: readonly Form[] = [
  {
    file: 'so-chi-tiet-thanh-toan-ngoai-te-s32-dn.docx',
    regime: 'tt99',
    code: 'S32-DN',
    title: PARTY_TITLE,
    usedFor: '(Dùng cho TK: 131, 331)',
    discount: true,
    preparer: 'Người ghi sổ',
    note: false,
  },
  {
    file: 'so-theo-doi-thanh-toan-ngoai-te-s33-dn.docx',
    regime: 'tt99',
    code: 'S33-DN',
    title: PAYMENT_TITLE,
    usedFor: '(Dùng cho các TK 136, 138, 141, 244, 334, 336, 338, 344)',
    discount: false,
    preparer: 'Người ghi sổ',
    note: false,
  },
  {
    file: 'so-chi-tiet-thanh-toan-ngoai-te-s13-dnn.docx',
    regime: 'tt133',
    code: 'S13-DNN',
    title: PARTY_TITLE,
    usedFor: '(Dùng cho TK: 131, 331)',
    discount: true,
    preparer: 'Người lập biểu',
    note: true,
  },
  {
    file: 'so-theo-doi-thanh-toan-ngoai-te-s14-dnn.docx',
    regime: 'tt133',
    code: 'S14-DNN',
    title: PAYMENT_TITLE,
    usedFor: '(Dùng cho các TK 136, 138, 141, 334, 336, 338)',
    discount: false,
    preparer: 'Người lập biểu',
    note: true,
  },
];

function book(form: Form): Promise<Buffer> {
  const page = LANDSCAPE;
  const width = page.width - page.left - page.right;
  const size = 18;
  // A, B, C, D, E, the rate, (the discount day), then the four movements and the four balances: foreign, then VND.
  const lead = [
    1100,
    1300,
    1100,
    1800,
    650,
    800,
    ...(form.discount ? [800] : []),
  ];
  const rest = width - lead.reduce((sum, item) => sum + item, 0);
  const foreign = Math.round((rest * 0.44) / 4);
  const base = Math.floor((rest - 4 * foreign) / 4);
  const widths = [
    ...lead,
    ...Array.from({ length: 4 }, () => [foreign, base]).flat(),
  ];
  widths[widths.length - 1] +=
    width - widths.reduce((sum, item) => sum + item, 0);
  const bk = 'd.fx.books[i]';
  const head = (content: string, extra: Partial<Cell> = {}): Cell => ({
    content,
    align: 'center',
    b: true,
    size,
    ...extra,
  });
  const cont = (): Cell => ({ content: '', vMerge: 'continue' });
  const cell = (tag: string, align: Cell['align'] = 'right'): Cell => ({
    content: `{${bk}.rows[i].${tag}}`,
    align,
    size,
  });
  const leadCount = lead.length;
  const high = (content: string): Cell => head(content, { vMerge: 'restart' });
  const row1: Cell[] = [
    high('Ngày, tháng ghi sổ'),
    head('Chứng từ', { span: 2 }),
    high('Diễn giải'),
    high('TK đối ứng'),
    high('Tỷ giá hối đoái'),
    ...(form.discount ? [high('Thời hạn được chiết khấu')] : []),
    head('Số phát sinh', { span: 4 }),
    head('Số dư', { span: 4 }),
  ];
  const row2: Cell[] = [
    cont(),
    high('Số hiệu'),
    high('Ngày, tháng'),
    ...Array.from({ length: leadCount - 3 }, cont),
    head('Nợ', { span: 2 }),
    head('Có', { span: 2 }),
    head('Nợ', { span: 2 }),
    head('Có', { span: 2 }),
  ];
  const row3: Cell[] = [
    ...Array.from({ length: leadCount }, cont),
    ...Array.from({ length: 4 }, () => [
      head('Ngoại tệ'),
      head('Quy ra VNĐ'),
    ]).flat(),
  ];
  const marks = [
    'A',
    'B',
    'C',
    'D',
    'E',
    ...Array.from({ length: widths.length - 5 }, (_, at) => String(at + 1)),
  ];
  const lineCells: Cell[] = [
    cell('dateText', 'center'),
    cell('number', 'center'),
    cell('voucherDateText', 'center'),
    cell('remarks', 'left'),
    cell('counter', 'center'),
    cell('rate'),
    ...(form.discount ? [cell('discountText', 'center')] : []),
    ...[
      'debitFx',
      'debit',
      'creditFx',
      'credit',
      'balanceDebitFx',
      'balanceDebit',
      'balanceCreditFx',
      'balanceCredit',
    ].map((name) => cell(name)),
  ];
  const body = [
    // The first paragraph of a book starts a page and carries the tag that opens the repetition.
    para(`Đơn vị: {d.company.name}{${bk}.marker}`, {
      run: { b: true, size: 20 },
    }).replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>'),
    para('Địa chỉ: {d.company.address}', { run: { b: true, size: 20 } }),
    para(`Mẫu số ${form.code}`, {
      align: 'right',
      before: 0,
      run: { b: true, size: 20 },
    }),
    ...ISSUED[form.regime].map((text) =>
      para(text, { align: 'right', run: { i: true, size: 18 } }),
    ),
    para(form.title, {
      align: 'center',
      before: 120,
      run: { b: true, size: 26 },
    }),
    para(form.usedFor, { align: 'center', run: { i: true, size: 20 } }),
    para(`Tài khoản: {${bk}.accountText}`, {
      align: 'center',
      run: { size: 20 },
    }),
    para(`Đối tượng: {${bk}.partyText}`, {
      align: 'center',
      run: { size: 20 },
    }),
    para(`Loại ngoại tệ: {${bk}.currencyText}`, {
      align: 'center',
      after: 120,
      run: { size: 20 },
    }),
    table({
      widths,
      grid: true,
      header: 4,
      rows: [
        row1,
        row2,
        row3,
        marks.map((mark) => head(mark, { b: false })),
        lineCells,
        // The row that closes the repetition of the lines: it is not printed.
        widths.map((_, index): Cell => ({
          content: index === 0 ? `{${bk}.rows[i+1].dateText}` : '',
          size,
        })),
      ],
    }),
    para('- Sổ này có ... trang, đánh số từ trang 01 đến trang ...', {
      before: 120,
      run: { size: 20 },
    }),
    para('- Ngày mở sổ: ...', { run: { size: 20 } }),
    para('Ngày..... tháng.... năm .......', {
      align: 'right',
      run: { i: true, size: 20 },
    }),
    table({
      widths: [
        Math.round(width / 3),
        Math.round(width / 3),
        width - 2 * Math.round(width / 3),
      ],
      rows: [
        [form.preparer, 'Kế toán trưởng', 'Người đại diện theo pháp luật'].map(
          (title, index): Cell => ({
            content: [
              para(title, { align: 'center', run: { b: true, size: 20 } }),
              para(index === 2 ? '(Ký, họ tên, đóng dấu)' : '(Ký, họ tên)', {
                align: 'center',
                run: { i: true, size: 18 },
              }),
            ],
            vAlign: 'top',
          }),
        ),
      ],
    }),
    ...(form.note
      ? [para(TT133_NOTE, { before: 480, run: { i: true, size: 18 } })]
      : []),
    // The tag that closes the repetition of the books: this paragraph is not printed.
    para(`{d.fx.books[i+1].accountText}`),
  ];
  return docx(body, page, 22);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {};
  for (const form of FORMS) files[form.file] = await book(form);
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
