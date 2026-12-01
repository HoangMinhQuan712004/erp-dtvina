/**
 * Writes the print templates the application ships (`server/print/templates/*.docx|xlsx`). Run it again after changing a
 * layout here and commit the files it writes:
 *
 *   pnpm exec tsx scripts/print/build-templates.ts
 *
 * The files follow the forms of Thông tư 99/2025/TT-BTC (ngày 27/10/2025) as the Ministry's layout is usually set: the
 * wording and the order of the parts are those of the form; the accountants of a company fix anything their auditor
 * wants differently by downloading the file from "Mẫu in", editing it in Word or Excel and uploading it as a new
 * revision. The tags are the ones "Mẫu in" lists for each type (`server/print/tags.ts`).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TT99_TEMPLATES } from '../../server/accounting/financial/tt99-templates.js';
import {
  A4,
  A5_LANDSCAPE,
  docx,
  imagePara,
  leaderLine,
  para,
  run,
  tab,
  table,
  type Cell,
} from './office.js';

const OUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../server/print/templates',
);

const CIRCULAR =
  '(Ban hành kèm theo Thông tư số 99/2025/TT-BTC ngày 27/10/2025 của Bộ trưởng Bộ Tài chính)';

/** The company's header: name, address and tax code, empty when the person prints without a header. */
const companyBlock = (): string[] => [
  para([run('Đơn vị: ', { b: true }), run('{d.company.name}', { b: true })]),
  para([run('Địa chỉ: '), run('{d.company.address}')]),
  para([run('Mã số thuế: '), run('{d.company.taxId}')]),
];

const formMark = (code: string): string[] => [
  para(`Mẫu số ${code}`, { align: 'center', run: { b: true } }),
  para(CIRCULAR, { align: 'center', run: { i: true, size: 18 } }),
];

const signatures = (
  width: number,
  titles: readonly string[],
  hint = '(Ký, họ tên)',
  height = 900,
): string => {
  const each = Math.floor(width / titles.length);
  const cell = (title: string): Cell => ({
    content: [
      para(title, { align: 'center', run: { b: true } }),
      para(hint, { align: 'center', run: { i: true, size: 22 } }),
    ],
    vAlign: 'top',
  });
  return table({
    widths: titles.map(() => each),
    rows: [titles.map(cell), titles.map(() => ({ content: [para('')] }))],
    rowHeight: height,
  });
};

const dateLine = (key: string): string =>
  para(
    `Ngày {d.${key}Day} tháng {d.${key}Month} năm {d.${key}Year}`,
    { align: 'center', run: { i: true } },
  );

// -------------------------------------------------------------- vouchers

async function voucher(kind: 'receipt' | 'payment'): Promise<Buffer> {
  const receipt = kind === 'receipt';
  const width = A5_LANDSCAPE.width - A5_LANDSCAPE.left - A5_LANDSCAPE.right;
  const body = [
    table({
      widths: [Math.round(width * 0.56), width - Math.round(width * 0.56)],
      rows: [
        [
          { content: companyBlock(), vAlign: 'top' },
          { content: formMark(receipt ? '01 - TT' : '02 - TT'), vAlign: 'top' },
        ],
      ],
    }),
    table({
      widths: [Math.round(width * 0.62), width - Math.round(width * 0.62)],
      rows: [
        [
          {
            content: [
              para(receipt ? 'PHIẾU THU' : 'PHIẾU CHI', {
                align: 'center',
                before: 120,
                run: { b: true, size: 34 },
              }),
              dateLine('postingDate'),
            ],
            vAlign: 'top',
          },
          {
            content: [
              para('Quyển số: ................'),
              para([run('Số: '), run('{d.number}', { b: true })]),
              para([run('Nợ: '), run('{d.paidTo.code}')]),
              para([run('Có: '), run('{d.paidFrom.code}')]),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    leaderLine(
      receipt ? 'Họ và tên người nộp tiền: ' : 'Họ và tên người nhận tiền: ',
      '{d.partyName}',
      width,
      { before: 100 },
    ),
    leaderLine('Địa chỉ: ', '', width),
    leaderLine(
      receipt ? 'Lý do nộp: ' : 'Lý do chi: ',
      '{d.remarks}',
      width,
    ),
    leaderLine('Số tiền: ', '{d.paidAmountText} {d.paidFromAccountCurrency}', width),
    leaderLine('(Viết bằng chữ): ', '{d.paidAmountWords}', width),
    leaderLine('Kèm theo: ', '', width, {
      tabs: [],
    }),
    para('Ngày ...... tháng ...... năm ......', {
      align: 'right',
      before: 60,
      run: { i: true },
    }),
    signatures(
      width,
      receipt
        ? ['Giám đốc', 'Kế toán trưởng', 'Người nộp tiền', 'Người lập phiếu', 'Thủ quỹ']
        : ['Giám đốc', 'Kế toán trưởng', 'Người lập phiếu', 'Thủ quỹ', 'Người nhận tiền'],
      '(Ký, họ tên)',
      560,
    ),
    leaderLine(
      '- Đã nhận đủ số tiền (viết bằng chữ): ',
      '{d.paidAmountWords}',
      width,
      { before: 60, run: { size: 22 } },
    ),
    leaderLine('+ Tỷ giá ngoại tệ (vàng, bạc, đá quý): ', '', width, {
      run: { size: 22 },
    }),
    leaderLine('+ Số tiền quy đổi: ', '', width, { run: { size: 22 } }),
  ];
  return docx(body, A5_LANDSCAPE, 22);
}

// ----------------------------------------------------- accounting voucher

async function journal(): Promise<Buffer> {
  const width = A4.width - A4.left - A4.right;
  const w = [700, 4438, 1000, 1750, width - 700 - 4438 - 1000 - 1750];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
  });
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: companyBlock(), vAlign: 'top' },
          {
            content: [
              para('PHIẾU KẾ TOÁN', { align: 'center', run: { b: true, size: 30 } }),
              dateLine('postingDate'),
              para([run('Số: '), run('{d.number}', { b: true })], {
                align: 'center',
              }),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    leaderLine('Loại chứng từ: ', '{d.voucherType.label}', width, { before: 120 }),
    leaderLine('Đối tượng: ', '{d.payToRecdFrom}', width),
    leaderLine('Diễn giải: ', '{d.userRemark}', width),
    para('', { after: 80 }),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [
          head('STT'),
          head('Diễn giải'),
          head('Tài khoản'),
          head('Nợ'),
          head('Có'),
        ],
        [
          { content: '{d.accounts[i].no}', align: 'center' },
          { content: '{d.accounts[i].userRemark}' },
          { content: '{d.accounts[i].account.code}', align: 'center' },
          { content: '{d.accounts[i].debitText}', align: 'right' },
          { content: '{d.accounts[i].creditText}', align: 'right' },
        ],
        [
          { content: '{d.accounts[i+1].no}', align: 'center' },
          { content: '' },
          { content: '' },
          { content: '' },
          { content: '' },
        ],
        [
          { content: 'Cộng', span: 3, align: 'center', b: true },
          { content: '{d.totalDebitText}', align: 'right', b: true },
          { content: '{d.totalCreditText}', align: 'right', b: true },
        ],
      ],
    }),
    leaderLine('Số tiền viết bằng chữ: ', '{d.totalDebitWords}', width, {
      before: 120,
    }),
    leaderLine('Kèm theo: ', '', width),
    para(
      'Ngày ...... tháng ...... năm ......',
      { align: 'right', before: 120, run: { i: true } },
    ),
    signatures(width, ['Người lập phiếu', 'Kế toán trưởng', 'Giám đốc']),
  ];
  return docx(body, A4, 26);
}

// ---------------------------------------------------------------- invoices

async function invoice(kind: 'sales' | 'purchase'): Promise<Buffer> {
  const sales = kind === 'sales';
  const width = A4.width - A4.left - A4.right;
  const w = [700, 3300, 800, 1100, 1700, width - 700 - 3300 - 800 - 1100 - 1700];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
  });
  const party = sales
    ? [
        leaderLine('Khách hàng: ', '{d.customerName}', width, { before: 120 }),
        leaderLine('Mã số thuế: ', '{d.taxId}', width),
        leaderLine('Địa chỉ: ', '{d.addressDisplay}', width),
      ]
    : [
        leaderLine('Nhà cung cấp: ', '{d.supplierName}', width, { before: 120 }),
        leaderLine('Mã số thuế: ', '{d.taxId}', width),
        leaderLine('Hoá đơn của nhà cung cấp: ', '{d.billNo}', width),
      ];
  const total = (label: string, tag: string, bold = false): string[] =>
    [
      para([run(label, { b: bold }), tab(), run(tag, { b: bold })], {
        tabs: [{ pos: width, val: 'right' }],
      }),
    ];
  // The letter head the invoice names (`letter_head`) and its terms (`terms`), printed only when they have something to print
  // (ERPNext's standard print format shows the letter head above the page, the terms under the totals).
  const optional = (tag: string, parts: readonly string[]): string[] => [
    para(`{d.${tag}:ifEM():hideBegin}`),
    ...parts,
    para(`{d.${tag}:hideEnd}`),
  ];
  const picture = { width: 2160000, height: 720000 };
  const letterHead = [
    ...optional('letterHeadImage', [imagePara('{d.letterHeadImage}', 101, picture)]),
    ...optional('letterHeadHeader', [para('{d.letterHeadHeader}', { after: 80 })]),
  ];
  const letterFoot = [
    ...optional('letterHeadFooterImage', [
      imagePara('{d.letterHeadFooterImage}', 102, picture),
    ]),
    ...optional('letterHeadFooter', [
      para('{d.letterHeadFooter}', { before: 80, align: 'center' }),
    ]),
  ];
  const terms = optional('termsText', [
    para('Điều khoản và điều kiện', { before: 160, run: { b: true } }),
    para('{d.termsText}'),
  ]);
  const body = [
    ...letterHead,
    table({
      widths: [Math.round(width * 0.5), width - Math.round(width * 0.5)],
      rows: [
        [
          { content: companyBlock(), vAlign: 'top' },
          {
            content: [
              para('{d.invoiceTitle}', {
                align: 'center',
                run: { b: true, size: 30 },
              }),
              para('(Chứng từ nội bộ, không phải hoá đơn điện tử)', {
                align: 'center',
                run: { i: true, size: 22 },
              }),
              dateLine('postingDate'),
              para([run('Số: '), run('{d.number}', { b: true })], {
                align: 'center',
              }),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    ...party,
    para('', { after: 80 }),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [
          head('STT'),
          head('Tên hàng hoá, dịch vụ'),
          head('ĐVT'),
          head('Số lượng'),
          head('Đơn giá'),
          head('Thành tiền'),
        ],
        [
          { content: '{d.items[i].no}', align: 'center' },
          { content: '{d.items[i].itemName}' },
          { content: '{d.items[i].uom.name}', align: 'center' },
          { content: '{d.items[i].qtyText}', align: 'right' },
          { content: '{d.items[i].rateText}', align: 'right' },
          { content: '{d.items[i].amountText}', align: 'right' },
        ],
        [
          { content: '{d.items[i+1].no}', align: 'center' },
          { content: '' },
          { content: '' },
          { content: '' },
          { content: '' },
          { content: '' },
        ],
      ],
    }),
    para('', { after: 60 }),
    ...total('Cộng tiền hàng: ', '{d.netTotalText}'),
    ...total('Thuế: ', '{d.totalTaxesAndChargesText}'),
    ...total('Tổng tiền thanh toán: ', '{d.grandTotalText}', true),
    leaderLine('Số tiền viết bằng chữ: ', '{d.grandTotalWords}', width, {
      before: 120,
    }),
    ...terms,
    para('', { after: 120 }),
    signatures(
      width,
      sales
        ? ['Người mua hàng', 'Người lập phiếu', 'Kế toán trưởng', 'Giám đốc']
        : ['Người bán hàng', 'Người lập phiếu', 'Kế toán trưởng', 'Giám đốc'],
    ),
    ...letterFoot,
  ];
  return docx(body, A4, 26);
}

// -------------------------------------------------------------- statements

/**
 * B01, B02 and B03 are Word files whose rows are fixed, as the Ministry's forms are: each line of the form is a row of the
 * table with its own label, indent and weight, and two tags `{d.ms_<code>.curText}` and `{d.ms_<code>.prevText}` for its
 * figures. (Word, not Excel: the PDF is the default output and the converter that is certain to be on a server, Writer,
 * does not read Excel; an accountant who prefers a sheet uploads an XLSX as another template.)
 */
async function statement(
  key: 'B01' | 'B02' | 'B03I' | 'B03D',
): Promise<Buffer> {
  const seed = TT99_TEMPLATES.find((t) => t.key === key)!;
  const title = {
    B01: 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH',
    B02: 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH',
    B03I: 'BÁO CÁO LƯU CHUYỂN TIỀN TỆ',
    B03D: 'BÁO CÁO LƯU CHUYỂN TIỀN TỆ',
  }[key];
  const method = { B01: '', B02: '', B03I: '(Theo phương pháp gián tiếp)', B03D: '(Theo phương pháp trực tiếp)' }[key];
  const form = { B01: 'B 01 - DN', B02: 'B 02 - DN', B03I: 'B 03 - DN', B03D: 'B 03 - DN' }[key];
  const asAt = key === 'B01';
  const width = A4.width - A4.left - A4.right;
  const w = [4300, 700, 1000, 1819, width - 4300 - 700 - 1000 - 1819];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 22,
  });
  const rows: Cell[][] = [
    [
      head(asAt ? 'TÀI SẢN' : 'CHỈ TIÊU'),
      head('Mã số'),
      head('Thuyết minh'),
      head('{d.period.curLabel}'),
      head('{d.period.prevLabel}'),
    ],
    ['1', '2', '3', '4', '5'].map((text) => ({
      content: text,
      align: 'center' as const,
      i: true,
      size: 20,
    })),
  ];
  for (const row of seed.rows) {
    if (!row.referenceCode.startsWith('ms_')) continue;
    if (row.hiddenCalculation) continue;
    const level = Math.min(row.indentationLevel, 3);
    const label = para(row.displayName, {
      left: level * 200,
      run: { b: row.boldText, i: row.italicText, size: 22 },
    });
    rows.push([
      { content: [label] },
      {
        content: row.referenceCode.slice(3),
        align: 'center',
        b: row.boldText,
        size: 22,
      },
      { content: '', size: 22 },
      {
        content: `{d.${row.referenceCode}.curText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
      {
        content: `{d.${row.referenceCode}.prevText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
    ]);
  }
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          {
            content: [
              para([run('Đơn vị báo cáo: ', { b: true }), run('{d.company.name}', { b: true })]),
              para([run('Địa chỉ: '), run('{d.company.address}')]),
              para([run('Mã số thuế: '), run('{d.company.taxId}')]),
            ],
            vAlign: 'top',
          },
          { content: formMark(form), vAlign: 'top' },
        ],
      ],
    }),
    para(title, { align: 'center', before: 160, run: { b: true, size: 28 } }),
    ...(method
      ? [para(method, { align: 'center', run: { b: true, size: 24 } })]
      : []),
    para(
      asAt
        ? 'Tại ngày {d.period.endText}'
        : 'Kỳ từ ngày {d.period.startText} đến ngày {d.period.endText}',
      { align: 'center', run: { i: true } },
    ),
    para('Đơn vị tính: {d.currencyName}', { align: 'right', after: 60, run: { size: 22 } }),
    table({ widths: w, grid: true, header: true, rows }),
    para('Lập, ngày {d.printedAtDay} tháng {d.printedAtMonth} năm {d.printedAtYear}', {
      align: 'right',
      before: 160,
      run: { i: true },
    }),
    signatures(width, ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'], '(Ký, họ tên)', 700),
  ];
  return docx(body, A4, 22);
}

/** A statement by the account tree: rows that repeat, the first four period columns. */
async function tree(title: string): Promise<Buffer> {
  const width = A4.width - A4.left - A4.right;
  const w = [width - 2 * 2100, 2100, 2100];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 22,
  });
  const cell = (tag: string): Cell => ({ content: tag, align: 'right', size: 22 });
  const body = [
    table({
      widths: [width],
      rows: [
        [
          {
            content: [
              para([run('Đơn vị báo cáo: ', { b: true }), run('{d.company.name}', { b: true })]),
              para([run('Địa chỉ: '), run('{d.company.address}')]),
              para([run('Mã số thuế: '), run('{d.company.taxId}')]),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    para(title, { align: 'center', before: 160, run: { b: true, size: 28 } }),
    para('{d.period.text}', {
      align: 'center',
      run: { i: true },
    }),
    para('Đơn vị tính: {d.currencyName}', { align: 'right', after: 60, run: { size: 22 } }),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [
          head('Chỉ tiêu'),
          head('{d.cols.c1}'),
          head('{d.cols.c2}'),
        ],
        [
          { content: '{d.rows[i].labelIndented}', size: 22 },
          cell('{d.rows[i].v1Text}'),
          cell('{d.rows[i].v2Text}'),
        ],
        [
          { content: '{d.rows[i+1].label}', size: 22 },
          { content: '' },
          { content: '' },
        ],
      ],
    }),
    para('Lập, ngày {d.printedAtDay} tháng {d.printedAtMonth} năm {d.printedAtYear}', {
      align: 'right',
      before: 160,
      run: { i: true },
    }),
    signatures(width, ['Người lập biểu', 'Kế toán trưởng', 'Giám đốc'], '(Ký, họ tên)', 700),
  ];
  return docx(body, A4, 22);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'phieu-thu-01-tt.docx': await voucher('receipt'),
    'phieu-chi-02-tt.docx': await voucher('payment'),
    'phieu-ke-toan.docx': await journal(),
    'hoa-don-ban.docx': await invoice('sales'),
    'hoa-don-mua.docx': await invoice('purchase'),
    'b01-dn.docx': await statement('B01'),
    'b02-dn.docx': await statement('B02'),
    'b03-dn-gian-tiep.docx': await statement('B03I'),
    'b03-dn-truc-tiep.docx': await statement('B03D'),
    'bang-can-doi-ke-toan.docx': await tree('BẢNG CÂN ĐỐI KẾ TOÁN THEO CÂY TÀI KHOẢN'),
    'bao-cao-ket-qua-kinh-doanh.docx': await tree('BÁO CÁO KẾT QUẢ KINH DOANH THEO CÂY TÀI KHOẢN'),
    'bao-cao-luu-chuyen-tien-te.docx': await tree('BÁO CÁO LƯU CHUYỂN TIỀN TỆ THEO LOẠI TÀI KHOẢN'),
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(OUT, name), content);
    console.log(name, content.length);
  }
  // The server is compiled by `tsc`, which carries no `.docx`: the same files are written as a TypeScript module the
  // seeder reads (`server/print/shipped-templates.ts`), so a built application ships them without a copy step.
  const lines = Object.entries(files).map(
    ([name, content]) => `  '${name}': '${content.toString('base64')}',`,
  );
  await writeFile(
    path.join(OUT, '..', 'shipped-templates.ts'),
    [
      '// Generated by scripts/print/build-templates.ts; do not edit.',
      '// The shipped print templates (`server/print/templates/*.docx`) as base64, so the build carries them.',
      'export const SHIPPED_TEMPLATES: Readonly<Record<string, string>> = {',
      ...lines,
      '};',
      '',
    ].join('\n'),
  );
}

await main();
