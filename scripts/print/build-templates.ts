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
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TT133_ALL_TEMPLATES,
  TT99_ALL_TEMPLATES,
} from '../../server/accounting/financial/template.js';
import { B09_DNN_SOURCES } from '../../server/accounting/notes/b09-dnn-sources.js';
import { B09_DNNKLT_SOURCES } from '../../server/accounting/notes/b09-dnnklt-sources.js';
import { B09_DNSN_SOURCES } from '../../server/accounting/notes/b09-dnsn-sources.js';
import {
  B09_DN_SOURCES,
  B09_DNKLT_SOURCES,
} from '../../server/accounting/notes/b09-tt99-sources.js';
import { NOTE_FORMS } from '../../server/accounting/notes/note-forms.js';
import {
  noteFrameworkOf,
  noteReportKey,
  interimNoteQuarter,
  type NoteFormKey,
} from '../../server/accounting/notes/note-types.js';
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
import { sheet, translated } from './words.js';
import type { InterimForm } from '../../server/accounting/financial/interim.js';
import { INTERIM_CONDENSED } from '../../server/accounting/financial/tt99-interim-rows.js';

const OUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../server/print/templates',
);

/**
 * What the circular itself says on the forms (tests/fixtures/circulars/tt99/): the form line, the line that says which circular issued
 * it, the subtitle, the notes. They are read from there, not typed here, so a template cannot drift from the fixture and
 * `tests/server/circular-tt99.test.ts` keeps both the same.
 */
interface FormFixture {
  readonly formLine: string;
  readonly issuedLine: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly columns: readonly string[];
  readonly notes: readonly string[];
  readonly signatureBlock: {
    readonly approvalLine: string;
    readonly titles: readonly string[];
    readonly hints: readonly string[];
  };
}
const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../tests/fixtures/circulars/tt99',
);
async function fixture(name: string): Promise<FormFixture> {
  return JSON.parse(
    await readFile(path.join(FIXTURES, name), 'utf8'),
  ) as FormFixture;
}
/** The fixtures of Thông tư 133/2016 (tests/fixtures/circulars/tt133/): the forms of the second accounting regime are built from them. */
const FIXTURES_133 = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../tests/fixtures/circulars/tt133',
);
type Regime = 'tt99' | 'tt133';
/** The layout block of a Circular 133 form (`layout` of its fixture): the lines the form prints around its table. */
interface Layout133 {
  readonly periodLine: string;
  readonly subtitleLine: string | null;
  readonly columnNumbers: readonly string[];
  readonly signature: {
    readonly dateLine: string;
    readonly signers: readonly { title: string; hint: string }[];
  };
  readonly notesLabel: string | null;
}
interface Form133 extends Omit<FormFixture, 'signatureBlock'> {
  readonly layout: Layout133;
}
async function fixture133(name: string): Promise<Form133> {
  return JSON.parse(
    await readFile(path.join(FIXTURES_133, name), 'utf8'),
  ) as Form133;
}

/** The company's header: name, address and tax code, empty when the person prints without a header. */
const companyBlock = (): string[] => [
  para([
    run(`${sheet('unit')}: `, { b: true }),
    run('{d.company.name}', { b: true }),
  ]),
  para([run(`${sheet('address')}: `), run('{d.company.address}')]),
  para([run(`${sheet('taxId')}: `), run('{d.company.taxId}')]),
];

/** The unit and the address only: the forms of the circular (01-TT, 02-TT, B01 to B03) have no tax code line. */
const unitBlock = (label: string): string[] => [
  para([run(`${label}: `, { b: true }), run('{d.company.name}', { b: true })]),
  para([run(`${sheet('address')}: `), run('{d.company.address}')]),
];

const formMark = (formLine: string, issued: string): string[] => [
  para(formLine, { align: 'center', run: { b: true } }),
  para(issued, { align: 'center', run: { i: true, size: 18 } }),
];

const signatures = (
  width: number,
  titles: readonly string[],
  hint: string | readonly string[] = sheet('signHint'),
  height = 900,
): string => {
  const each = Math.floor(width / titles.length);
  const cell = (title: string, index: number): Cell => ({
    content: [
      para(title, { align: 'center', run: { b: true } }),
      para(typeof hint === 'string' ? hint : (hint[index] ?? ''), {
        align: 'center',
        run: { i: true, size: 22 },
      }),
    ],
    vAlign: 'top',
  });
  return table({
    widths: titles.map(() => each),
    rows: [
      titles.map((title, index) => cell(title, index)),
      titles.map(() => ({ content: [para('')] })),
    ],
    rowHeight: height,
  });
};

// `datePosting` holds the tags of the posting date inside its words, so each language orders day, month and year its own way.
const dateLine = (key: string): string =>
  para(
    key === 'postingDate'
      ? sheet('datePosting')
      : `Ngày {d.${key}Day} tháng {d.${key}Month} năm {d.${key}Year}`,
    { align: 'center', run: { i: true } },
  );

/**
 * The amount in words, a line shown only when the print has words for it (Vietnamese and English do; the engine hides the line when
 * the tag is empty, the way `fieldLine` hides an empty field).
 */
const inWords = (
  label: string,
  tag: string,
  width: number,
  before: number,
): string[] => {
  const name = tag.slice(3, -1);
  return [
    para(`{d.${name}:ifEM():hideBegin}`),
    leaderLine(`${label}: `, tag, width, { before }),
    para(`{d.${name}:hideEnd}`),
  ];
};

// -------------------------------------------------------------- vouchers

interface VoucherFixture {
  readonly form: string;
  readonly formLine: string;
  readonly issuedLine: string;
  readonly fields: readonly string[];
}
/** What the Circular 133 `forms.json` gives besides the fields (the Circular 99 one puts them among the fields). */
interface Voucher133 {
  readonly signatures?: readonly { title: string; hint: string }[];
  readonly signedDateLine?: string;
  readonly receiptLines?: readonly string[];
  readonly footerLine?: string;
}

async function voucher(
  kind: 'receipt' | 'payment',
  regime: Regime = 'tt99',
): Promise<Buffer> {
  const receipt = kind === 'receipt';
  const forms = JSON.parse(
    await readFile(
      path.join(regime === 'tt133' ? FIXTURES_133 : FIXTURES, 'forms.json'),
      'utf8',
    ),
  ) as { forms: readonly (VoucherFixture & Voucher133)[] };
  const form = forms.forms.find(
    (item) => item.form === (receipt ? '01-TT' : '02-TT'),
  )!;
  // The signatures, in the order and with the words of the form: "Giám đốc (Ký, họ tên, đóng dấu)". Circular 133 gives them as a list.
  const signed: { title: string; hint: string }[] =
    regime === 'tt133'
      ? form.signatures!.map((item) => ({
          title: item.title,
          hint: item.hint,
        }))
      : form.fields
          .map((line) => /^(.+?) \((Ký, họ tên(?:, đóng dấu)?)\)$/u.exec(line))
          .filter((match): match is RegExpExecArray => match !== null)
          .map((match) => ({ title: match[1], hint: `(${match[2]})` }));
  const trailer =
    regime === 'tt133'
      ? form.footerLine
        ? [form.footerLine]
        : []
      : form.fields.filter((line) => /^(\(Liên|Ghi chú:)/u.test(line));
  const signedDate =
    regime === 'tt133'
      ? form.signedDateLine!
      : 'Ngày ...... tháng ...... năm ......';
  const width = A5_LANDSCAPE.width - A5_LANDSCAPE.left - A5_LANDSCAPE.right;
  const body = [
    table({
      widths: [Math.round(width * 0.56), width - Math.round(width * 0.56)],
      rows: [
        [
          { content: unitBlock(sheet('unit')), vAlign: 'top' },
          { content: formMark(form.formLine, form.issuedLine), vAlign: 'top' },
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
    leaderLine(receipt ? 'Lý do nộp: ' : 'Lý do chi: ', '{d.remarks}', width),
    leaderLine(
      'Số tiền: ',
      '{d.paidAmountText} {d.paidFromAccountCurrency}',
      width,
    ),
    leaderLine('(Viết bằng chữ): ', '{d.paidAmountWords}', width),
    leaderLine('Kèm theo: ', '', width, {
      tabs: [],
    }),
    leaderLine('Chứng từ gốc: ', '', width),
    para(signedDate, {
      align: 'right',
      before: 60,
      run: { i: true },
    }),
    signatures(
      width,
      signed.map((item) => item.title),
      signed.map((item) => item.hint),
      560,
    ),
    leaderLine(
      regime === 'tt133'
        ? `${form.receiptLines![0]} `
        : '- Đã nhận đủ số tiền (viết bằng chữ): ',
      '{d.paidAmountWords}',
      width,
      { before: 60, run: { size: 22 } },
    ),
    leaderLine(
      regime === 'tt133'
        ? `${form.receiptLines![1]} `
        : '+ Tỷ giá ngoại tệ (vàng bạc, đá quý): ',
      '',
      width,
      { run: { size: 22 } },
    ),
    leaderLine(
      regime === 'tt133' ? `${form.receiptLines![2]} ` : '+ Số tiền quy đổi: ',
      '',
      width,
      { run: { size: 22 } },
    ),
    ...trailer.map((line) =>
      para(line, { run: { i: line.startsWith('Ghi chú'), size: 20 } }),
    ),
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
              para(sheet('journalTitle'), {
                align: 'center',
                run: { b: true, size: 30 },
              }),
              dateLine('postingDate'),
              para(
                [run(`${sheet('number')}: `), run('{d.number}', { b: true })],
                {
                  align: 'center',
                },
              ),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    leaderLine(`${sheet('voucherType')}: `, '{d.voucherType.label}', width, {
      before: 120,
    }),
    leaderLine(`${sheet('party')}: `, '{d.payToRecdFrom}', width),
    leaderLine(`${sheet('remark')}: `, '{d.userRemark}', width),
    para('', { after: 80 }),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [
          head(sheet('stt')),
          head(sheet('remark')),
          head(sheet('account')),
          head(sheet('debit')),
          head(sheet('credit')),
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
          { content: sheet('total'), span: 3, align: 'center', b: true },
          { content: '{d.totalDebitText}', align: 'right', b: true },
          { content: '{d.totalCreditText}', align: 'right', b: true },
        ],
      ],
    }),
    ...inWords(sheet('inWords'), '{d.totalDebitWords}', width, 120),
    leaderLine(`${sheet('attached')}: `, '', width),
    para(sheet('dateBlank'), { align: 'right', before: 120, run: { i: true } }),
    signatures(width, [
      sheet('preparer'),
      sheet('chiefAccountant'),
      sheet('director'),
    ]),
  ];
  return docx(body, A4, 26);
}

// ---------------------------------------------------------------- invoices

async function invoice(kind: 'sales' | 'purchase'): Promise<Buffer> {
  const sales = kind === 'sales';
  const width = A4.width - A4.left - A4.right;
  const w = [
    700,
    3300,
    800,
    1100,
    1700,
    width - 700 - 3300 - 800 - 1100 - 1700,
  ];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
  });
  const party = sales
    ? [
        leaderLine(`${sheet('customer')}: `, '{d.customerName}', width, {
          before: 120,
        }),
        leaderLine(`${sheet('taxId')}: `, '{d.taxId}', width),
        leaderLine(`${sheet('address')}: `, '{d.addressDisplay}', width),
      ]
    : [
        leaderLine(`${sheet('supplier')}: `, '{d.supplierName}', width, {
          before: 120,
        }),
        leaderLine(`${sheet('taxId')}: `, '{d.taxId}', width),
        leaderLine(`${sheet('supplierBill')}: `, '{d.billNo}', width),
      ];
  const total = (label: string, tag: string, bold = false): string[] => [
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
    ...optional('letterHeadImage', [
      imagePara('{d.letterHeadImage}', 101, picture),
    ]),
    ...optional('letterHeadHeader', [
      para('{d.letterHeadHeader}', { after: 80 }),
    ]),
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
    para(sheet('terms'), { before: 160, run: { b: true } }),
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
              para(sheet('internalNote'), {
                align: 'center',
                run: { i: true, size: 22 },
              }),
              dateLine('postingDate'),
              para(
                [run(`${sheet('number')}: `), run('{d.number}', { b: true })],
                {
                  align: 'center',
                },
              ),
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
          head(sheet('stt')),
          head(sheet('itemName')),
          head(sheet('uom')),
          head(sheet('qty')),
          head(sheet('rate')),
          head(sheet('amount')),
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
    ...total(`${sheet('netTotal')}: `, '{d.netTotalText}'),
    ...total(`${sheet('taxes')}: `, '{d.totalTaxesAndChargesText}'),
    ...total(`${sheet('grandTotal')}: `, '{d.grandTotalText}', true),
    ...inWords(sheet('inWords'), '{d.grandTotalWords}', width, 120),
    ...terms,
    para('', { after: 120 }),
    signatures(
      width,
      sales
        ? [
            sheet('buyer'),
            sheet('preparer'),
            sheet('chiefAccountant'),
            sheet('director'),
          ]
        : [
            sheet('seller'),
            sheet('preparer'),
            sheet('chiefAccountant'),
            sheet('director'),
          ],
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
  key: 'B01' | 'B01KLT' | 'B02' | 'B03I' | 'B03D',
  // B02-DNKLT and B03-DNKLT have no layout of their own: the circular prints them on the forms of B02-DN and B03-DN (Điều 24
  // khoản 3) under their own form numbers (Điều 17 khoản 2b).
  formLine?: string,
): Promise<Buffer> {
  const seed = TT99_ALL_TEMPLATES.find((t) => t.key === key)!;
  const fx = await fixture(
    {
      B01: 'b01-dn.json',
      B01KLT: 'b01-dnklt.json',
      B02: 'b02-dn.json',
      B03I: 'b03-dn-indirect.json',
      B03D: 'b03-dn-direct.json',
    }[key],
  );
  const asAt = key === 'B01' || key === 'B01KLT';
  const width = A4.width - A4.left - A4.right;
  const w = [4300, 700, 1000, 1819, width - 4300 - 700 - 1000 - 1819];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 22,
  });
  // The heads are the form's: "TÀI SẢN" or "CHỈ TIÊU", "Mã số", "Thuyết minh", then the two period titles the print fills in
  // (`{d.period.curLabel}`: "Số cuối năm" or "Năm nay"), and B01 keeps the "(3)" that points at its third note.
  const marker = (column: string): string =>
    /\s\(\d\)$/u.test(column) ? ` ${column.slice(-3)}` : '';
  const rows: Cell[][] = [
    [
      head(fx.columns[0]),
      head(fx.columns[1]),
      head(fx.columns[2]),
      head(`{d.period.curLabel}${marker(fx.columns[3])}`),
      head(`{d.period.prevLabel}${marker(fx.columns[4])}`),
    ],
    ['1', '2', '3', '4', '5'].map((text) => ({
      content: text,
      align: 'center' as const,
      i: true,
      size: 20,
    })),
  ];
  for (const row of seed.rows) {
    const isHeading = row.dataSource === 'blankLine' && row.displayName !== '';
    if (!row.referenceCode.startsWith('ms_') && !isHeading) continue;
    if (row.hiddenCalculation) continue;
    const level = Math.min(row.indentationLevel, 3);
    const label = para(row.displayName, {
      left: level * 200,
      run: { b: row.boldText, i: row.italicText, size: 22 },
    });
    rows.push([
      { content: [label] },
      {
        content: isHeading ? '' : row.referenceCode.slice(3),
        align: 'center',
        b: row.boldText,
        size: 22,
      },
      { content: '', size: 22 },
      {
        content: isHeading ? '' : `{d.${row.referenceCode}.curText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
      {
        content: isHeading ? '' : `{d.${row.referenceCode}.prevText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
    ]);
  }
  // The notes of the form: B01's three numbered notes and B03's "Ghi chú" go under the signatures, B02's "(*)" above them.
  const noteParas = fx.notes.map((note) =>
    para(note, { before: 40, run: { i: true, size: 20 } }),
  );
  const subtitle = fx.subtitle
    ? [para(fx.subtitle, { align: 'center', run: { b: true, size: 24 } })]
    : [];
  const dateText = asAt
    ? 'Tại ngày {d.period.endText} (1)'
    : 'Kỳ kế toán từ ngày {d.period.startText} đến ngày {d.period.endText}';
  const date = [para(dateText, { align: 'center', run: { i: true } })];
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: unitBlock(sheet('reportingUnit')), vAlign: 'top' },
          {
            content: formMark(formLine ?? fx.formLine, fx.issuedLine),
            vAlign: 'top',
          },
        ],
      ],
    }),
    para(fx.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    // B01 and B02 put the period first and the subtitle after it; B03 puts its method (the subtitle) first.
    ...(asAt ? [...date, ...subtitle] : [...subtitle, ...date]),
    para(sheet('currencyUnit'), {
      align: 'right',
      after: 60,
      run: { size: 22 },
    }),
    table({ widths: w, grid: true, header: true, rows }),
    ...(key === 'B02' ? noteParas : []),
    para(fx.signatureBlock.approvalLine, {
      align: 'right',
      before: 160,
      run: { i: true },
    }),
    signatures(width, fx.signatureBlock.titles, fx.signatureBlock.hints, 700),
    ...(key === 'B02' ? [] : noteParas),
  ];
  return docx(body, A4, 22);
}

/**
 * The interim statements of Thông tư 99 (B01a, B02a, B03a full; B01b, B02b, B03b condensed), from their fixtures: the lines of a full
 * form are those of the annual template (the circular prints "..." for them), those of a condensed form the ones it prints.
 */
async function interimStatement(
  form: InterimForm,
  method: 'indirect' | 'direct' = 'indirect',
): Promise<Buffer> {
  const base = form.slice(0, 3) as 'b01' | 'b02' | 'b03';
  const fx = (await fixture(
    form === 'b03a' ? `b03a-dn-${method}.json` : `${form}-dn.json`,
  )) as FormFixture & {
    readonly columnGroups?: readonly {
      readonly label: string;
      readonly columns: readonly number[];
    }[];
  };
  const annual =
    base === 'b01'
      ? 'B01'
      : base === 'b02'
        ? 'B02'
        : method === 'direct'
          ? 'B03D'
          : 'B03I';
  const lines =
    form === 'b01b' || form === 'b02b' || form === 'b03b'
      ? INTERIM_CONDENSED[form].map((line) => ({
          code: line.code,
          name: line.name,
          level: line.indent,
          bold: line.bold,
          italic: false,
        }))
      : TT99_ALL_TEMPLATES.find((t) => t.key === annual)!
          .rows.filter(
            (row) =>
              !row.hiddenCalculation &&
              (row.referenceCode.startsWith('ms_') ||
                (row.dataSource === 'blankLine' && row.displayName !== '')),
          )
          .map((row) => ({
            code: row.referenceCode.startsWith('ms_')
              ? row.referenceCode.slice(3)
              : null,
            name: row.displayName,
            level: Math.min(row.indentationLevel, 3),
            bold: row.boldText,
            italic: row.italicText,
          }));
  const width = A4.width - A4.left - A4.right;
  const figures = fx.columns.length - 3;
  const first = figures > 2 ? 3300 : 4300;
  const middle = figures > 2 ? [560, 840] : [700, 1000];
  const rest = width - first - middle[0] - middle[1];
  const each = Math.floor(rest / figures);
  const w = [
    first,
    ...middle,
    ...Array.from({ length: figures }, (_, at) =>
      at === figures - 1 ? rest - each * (figures - 1) : each,
    ),
  ];
  const size = figures > 2 ? 18 : 22;
  const head = (text: string, span = 1): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size,
    span,
  });
  const groups = fx.columnGroups ?? [];
  // "Quý....." is where the person writes the quarter.
  const label = (text: string): string =>
    text.replace(/^Quý\.+$/u, 'Quý {d.period.quarterText}');
  const rows: Cell[][] = [];
  if (groups.length)
    rows.push([
      head(fx.columns[0]!),
      head(fx.columns[1]!),
      head(fx.columns[2]!),
      ...groups.map((group) => head(label(group.label), group.columns.length)),
    ]);
  rows.push(
    fx.columns.map((column, at) => head(groups.length && at < 3 ? '' : column)),
  );
  rows.push(
    fx.columns.map((_, at) => ({
      content: String(at + 1),
      align: 'center' as const,
      i: true,
      size: 18,
    })),
  );
  const tags = ['curText', 'prevText', 'ytdText', 'ytdPrevText'];
  for (const line of lines)
    rows.push([
      {
        content: [
          para(line.name, {
            left: line.level * 160,
            run: { b: line.bold, i: line.italic, size },
          }),
        ],
      },
      { content: line.code ?? '', align: 'center', b: line.bold, size },
      { content: '', size },
      ...tags.slice(0, figures).map((name): Cell => ({
        content: line.code ? `{d.ms_${line.code}.${name}}` : '',
        align: 'right',
        b: line.bold,
        size,
      })),
    ]);
  const subtitle = (fx.subtitle ?? '')
    .split('\n')
    .filter(Boolean)
    .map((text) => para(text, { align: 'center', run: { b: true, size: 24 } }));
  const date = para(
    base === 'b01'
      ? 'Tại ngày {d.period.endText}'
      : 'Kỳ kế toán từ ngày {d.period.startText} đến ngày {d.period.endText}',
    { align: 'center', run: { i: true } },
  );
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: unitBlock(sheet('reportingUnit')), vAlign: 'top' },
          { content: formMark(fx.formLine, fx.issuedLine), vAlign: 'top' },
        ],
      ],
    }),
    para(fx.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    // Every interim form of the gazette (Công báo 1579+1580) prints "(Dạng …)" under the title, then the date or the period.
    ...subtitle,
    date,
    para(sheet('currencyUnit'), {
      align: 'right',
      after: 60,
      run: { size: 22 },
    }),
    table({ widths: w, grid: true, header: true, rows }),
    para(fx.signatureBlock.approvalLine, {
      align: 'right',
      before: 160,
      run: { i: true },
    }),
    signatures(width, fx.signatureBlock.titles, fx.signatureBlock.hints, 700),
  ];
  return docx(body, A4, 22);
}

/**
 * B01a-DNN, B01b-DNN, B02-DNN and B03-DNN of Thông tư 133/2016/TT-BTC: the same Word table with a row for each line of the form, from the
 * Circular 133 fixture (tests/fixtures/circulars/tt133/) and the Circular 133 template, so the words, the order and the codes are the
 * circular's. The lines around the table (period, subtitle, notes, signatures) are the fixture's `layout`.
 */
async function statement133(
  key: 'B01a' | 'B01b' | 'B01KLT' | 'B01SN' | 'B02' | 'B02SN' | 'B03I' | 'B03D',
): Promise<Buffer> {
  const seed = TT133_ALL_TEMPLATES.find((t) => t.key === key)!;
  const fx = await fixture133(
    {
      B01a: 'b01a-dnn.json',
      B01b: 'b01b-dnn.json',
      B01KLT: 'b01-dnnklt.json',
      B01SN: 'b01-dnsn.json',
      B02: 'b02-dnn.json',
      B02SN: 'b02-dnsn.json',
      B03I: 'b03-dnn-indirect.json',
      B03D: 'b03-dnn-direct.json',
    }[key],
  );
  const asAt =
    key === 'B01a' || key === 'B01b' || key === 'B01KLT' || key === 'B01SN';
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
      head(fx.columns[0]),
      head(fx.columns[1]),
      head(fx.columns[2]),
      head('{d.period.curLabel}'),
      head('{d.period.prevLabel}'),
    ],
    fx.layout.columnNumbers.map((text) => ({
      content: text,
      align: 'center' as const,
      i: true,
      size: 20,
    })),
  ];
  for (const row of seed.rows) {
    const isHeading = row.dataSource === 'blankLine' && row.displayName !== '';
    if (!row.referenceCode.startsWith('ms_') && !isHeading) continue;
    if (row.hiddenCalculation) continue;
    const level = Math.min(row.indentationLevel, 3);
    rows.push([
      {
        content: [
          para(row.displayName, {
            left: level * 200,
            run: { b: row.boldText, i: row.italicText, size: 22 },
          }),
        ],
      },
      {
        content: isHeading ? '' : row.referenceCode.slice(3),
        align: 'center',
        b: row.boldText,
        size: 22,
      },
      { content: '', size: 22 },
      {
        content: isHeading ? '' : `{d.${row.referenceCode}.curText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
      {
        content: isHeading ? '' : `{d.${row.referenceCode}.prevText}`,
        align: 'right',
        b: row.boldText,
        size: 22,
      },
    ]);
  }
  const layout = fx.layout;
  const sign = layout.signature;
  const period = asAt
    ? 'Tại ngày {d.period.endText}'
    : 'Năm {d.period.yearText}';
  const subtitle = layout.subtitleLine
    ? [para(layout.subtitleLine, { align: 'center', run: { i: true } })]
    : [];
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: unitBlock(sheet('reportingUnit')), vAlign: 'top' },
          { content: formMark(fx.formLine, fx.issuedLine), vAlign: 'top' },
        ],
      ],
    }),
    para(fx.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    ...(key === 'B03I' || key === 'B03D'
      ? [...subtitle, para(period, { align: 'center', run: { i: true } })]
      : [para(period, { align: 'center', run: { i: true } }), ...subtitle]),
    para(sheet('currencyUnit'), {
      align: 'right',
      after: 60,
      run: { size: 22 },
    }),
    table({ widths: w, grid: true, header: true, rows }),
    para(sign.dateLine, { align: 'right', before: 160, run: { i: true } }),
    signatures(
      width,
      sign.signers.map((signer) => signer.title),
      sign.signers.map((signer) => signer.hint),
      700,
    ),
    ...(layout.notesLabel
      ? [para(layout.notesLabel, { before: 80, run: { b: true, size: 20 } })]
      : []),
    ...fx.notes.map((note) =>
      para(note, { before: 40, run: { i: true, size: 20 } }),
    ),
  ];
  return docx(body, A4, 22);
}

/** How the official gazette sets the words of a Thuyết minh (`scripts/circulars/note_styles.py` reads it from the gazette's pages). */
type Face = '' | 'b' | 'i' | 'bi';
type Faces = Face | readonly (readonly [string, Face])[];
interface NoteStyle {
  /** The line "(Áp dụng cho doanh nghiệp …)" under the period, where the form has it. */
  readonly subtitle: Face | null;
  /** By the `order` of the row. */
  readonly rows: Readonly<Record<string, Faces>>;
  /** The column names of each table, and the first column's name where it is set apart from them. */
  readonly heads: Readonly<
    Record<string, { readonly style: Face; readonly first?: Faces }>
  >;
}

const face = (style: Face) => ({
  b: style.includes('b'),
  i: style.includes('i'),
});

/** The words as one paragraph, each piece in its own face. */
const set = (
  text: string,
  faces: Faces,
  size: number,
  props: Parameters<typeof para>[1] = {},
): string =>
  para(
    typeof faces === 'string'
      ? [run(text, { ...face(faces), size })]
      : faces.map(([piece, style]) => run(piece, { ...face(style), size })),
    props,
  );

/**
 * B09 (Thuyết minh Báo cáo tài chính, Thông tư 133 and Thông tư 99): the form as the circular lays it out, from the rows of the note forms. A part the
 * person writes is `{d.t<order>}`; a line of a table is `{d.r<order>.name}` and `{d.r<order>.c<i>Text}`; the lines made one for each account
 * repeat (`{d.d<order>[i]...}`). The figures come from `noteData` (`server/print/report-data.ts`).
 */
async function noteForm(key: NoteFormKey): Promise<Buffer> {
  const form = NOTE_FORMS.find((item) => item.key === key)!;
  const file = {
    b09dnn: 'b09-dnn',
    b09dnnklt: 'b09-dnnklt',
    b09dnsn: 'b09-dnsn',
    b09dn: 'b09-dn',
    b09dnklt: 'b09-dnklt',
    b09a: 'b09a-dn',
  }[noteReportKey(key)]!;
  const fx = (await (noteFrameworkOf(key) === 'tt133'
    ? fixture133(`${file}.json`)
    : fixture(`${file}.json`))) as unknown as Form133;
  // Where a row's figures come from decides its tags (`noteTags`): a line made for each account repeats.
  const sources: Record<number, { typedName?: boolean; perAccount?: unknown }> =
    {
      b09dnn: B09_DNN_SOURCES,
      b09dnnklt: B09_DNNKLT_SOURCES,
      b09dnsn: B09_DNSN_SOURCES,
      b09dn: B09_DN_SOURCES,
      b09dnklt: B09_DNKLT_SOURCES,
    }[noteReportKey(key)] ?? {};
  const style = (
    JSON.parse(
      await readFile(new URL('./note-styles.json', import.meta.url), 'utf8'),
    ) as Record<string, NoteStyle>
  )[noteReportKey(key)]!;
  // A row the gazette's text could not be matched to takes the face most rows of its kind have.
  const usual: Record<string, Face> = {
    section: 'b',
    tableTitle: 'bi',
    tableGroup: 'b',
    tableTotal: 'b',
  };
  const faceOf = (row: (typeof form.rows)[number]): Faces =>
    style.rows[row.order] ?? usual[row.type] ?? '';
  const width = A4.width - A4.left - A4.right;
  const body: string[] = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: unitBlock(sheet('reportingUnit')), vAlign: 'top' },
          { content: formMark(form.formLine, form.issuedLine), vAlign: 'top' },
        ],
      ],
    }),
    para(fx.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    // B09-DNKLT of Circular 99 and the interim B09a name the period by its two days; the others by the year.
    para(
      fx.layout.periodLine?.startsWith('Kỳ kế toán') || interimNoteQuarter(key)
        ? 'Kỳ kế toán từ ngày {d.period.startText} đến ngày {d.period.endText}'
        : 'Năm {d.period.yearText}',
      { align: 'center', run: { i: true } },
    ),
    ...(fx.layout.subtitleLine && style.subtitle !== null
      ? [set(fx.layout.subtitleLine, style.subtitle, 22, { align: 'center' })]
      : []),
  ];
  /** A row of words: a heading, or a label or part with the text the person wrote under it. */
  const words = (row: (typeof form.rows)[number], size: number): string[] => [
    set(row.name ?? '', faceOf(row), size),
    ...(row.type === 'tableGroup'
      ? []
      : [para(`{d.t${row.order}}`, { run: { size } })]),
  ];
  const tableOf = (id: string, rows: typeof form.rows): string => {
    const spec = form.tables.find((item) => item.id === id)!;
    const figures = spec.columns.length;
    const first = Math.round(
      width * (figures > 4 ? 0.24 : figures === 4 ? 0.36 : 0.5),
    );
    // A table of many columns takes smaller type, so a figure in the billions stays on one line of the page.
    const size = figures >= 8 ? 12 : figures >= 5 ? 15 : 20;
    const each = Math.floor((width - first) / figures);
    const widths = [
      first,
      ...spec.columns.map((_, at) =>
        at === figures - 1 ? width - first - each * (figures - 1) : each,
      ),
    ];
    const heading = style.heads[id] ?? {
      style: noteFrameworkOf(key) === 'tt133' ? '' : 'b',
    };
    const head = (text: string, span = 1, faces = heading.style): Cell => ({
      content: [set(text, faces, size, { align: 'center' })],
      shade: 'F2F2F2',
      span,
    });
    const out: Cell[][] = [];
    // A heading over a group of columns ("Cuối năm" over "Giá gốc" and "Dự phòng") is a row of its own above the column names.
    if (spec.columnGroups) {
      const over: Cell[] = [head('')];
      for (let column = 0; column < figures; column += 1) {
        const group = spec.columnGroups.find(
          (item) => item.columns[0] === column,
        );
        over.push(head(group?.label ?? '', group?.columns.length ?? 1));
        if (group) column += group.columns.length - 1;
      }
      out.push(over);
    }
    out.push([
      head(
        spec.firstColumn ?? '',
        1,
        'first' in heading ? heading.first : undefined,
      ),
      ...spec.columns.map((label) => head(label)),
    ]);
    for (const row of rows) {
      // A heading inside the table ("Nguyên giá") and a line of words ("b) Đầu tư …", with what the person wrote under it) take
      // the whole width, where the form has them.
      if (row.type !== 'tableRow' && row.type !== 'tableTotal') {
        out.push([
          {
            content: words(row, size),
            span: figures + 1,
          },
        ]);
        continue;
      }
      const faces = faceOf(row);
      // The figures of a total are bold like its name.
      const bold = row.type === 'tableTotal';
      // A name the person types, or the account's own, takes the face the form's line starts with.
      const named = face(typeof faces === 'string' ? faces : faces[0][1]);
      const source = sources[row.order];
      const cells = (prefix: string): Cell[] =>
        spec.columns.map((_, at) => ({
          content: `{d.${prefix}.c${at}Text}`,
          align: 'right',
          b: bold,
          size,
        }));
      if (source?.perAccount) {
        out.push([
          { content: `{d.d${row.order}[i].name}`, ...named, size },
          ...cells(`d${row.order}[i]`),
        ]);
        out.push([
          { content: `{d.d${row.order}[i+1].name}`, ...named, size },
          ...spec.columns.map(() => ({ content: '', size })),
        ]);
      } else {
        out.push([
          source?.typedName
            ? { content: `{d.r${row.order}.name}`, ...named, size }
            : { content: [set(row.name ?? '', faces, size)] },
          ...cells(`r${row.order}`),
        ]);
      }
    }
    return table({ widths, grid: true, header: true, rows: out });
  };
  for (let at = 0; at < form.rows.length; at += 1) {
    const row = form.rows[at];
    if (row.type === 'section')
      body.push(set(row.name ?? '', faceOf(row), 24, { before: 160 }));
    else if (row.type === 'part' || row.type === 'text')
      body.push(
        set(row.name ?? '', faceOf(row), 22, { before: 60 }),
        para(`{d.t${row.order}}`, { run: { size: 22 } }),
      );
    else if (row.type === 'tableTitle' && row.table) {
      body.push(set(row.name ?? '', faceOf(row), 22, { before: 100 }));
      const lines: (typeof form.rows)[number][] = [];
      while (form.rows[at + 1]?.table === row.table) {
        at += 1;
        lines.push(form.rows[at]);
      }
      if (
        lines.some(
          (line) => line.type === 'tableRow' || line.type === 'tableTotal',
        )
      )
        body.push(tableOf(row.table, lines));
      // A title with words only under it: no table to draw.
      else for (const line of lines) body.push(...words(line, 22));
    }
  }
  const sign = fx.layout.signature;
  body.push(
    para(sign.dateLine, { align: 'right', before: 160, run: { i: true } }),
    signatures(
      width,
      sign.signers.map((signer) => signer.title),
      sign.signers.map((signer) => signer.hint),
      700,
    ),
  );
  return docx(body, A4, 22);
}

/**
 * F01-DNN, the trial balance the tax office reads (Thông tư 133, Phụ lục 2, mục III): a blank form whose rows are the company's accounts.
 * The rows repeat (`rows`), six columns of figures and a total row; the figures are the account trial balance of the report engine
 * (`server/print/trial-data.ts`).
 */
async function f01(): Promise<Buffer> {
  const fx = JSON.parse(
    await readFile(path.join(FIXTURES_133, 'f01-dnn.json'), 'utf8'),
  ) as {
    readonly title: string;
    readonly formLine: string;
    readonly issuedLine: string;
    readonly notes: readonly string[];
    readonly layout: {
      readonly columnHeads: readonly {
        label: string;
        columns: readonly string[];
      }[];
      readonly columnNumbers: readonly string[];
      readonly totalRow: { label: string };
      readonly notesLabel: string | null;
      readonly signature: Layout133['signature'];
    };
  };
  const width = A4.width - A4.left - A4.right;
  const number = 950;
  const name = 1900;
  const figure = Math.floor((width - number - name) / 6);
  const w = [
    number,
    name,
    figure,
    figure,
    figure,
    figure,
    figure,
    width - number - name - figure * 5,
  ];
  const head = (text: string, span = 1): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 20,
    span,
  });
  const heads = fx.layout.columnHeads;
  const figureCell = (tag: string): Cell => ({
    content: tag,
    align: 'right',
    size: 17,
  });
  const rows: Cell[][] = [
    [
      head(heads[0].label),
      head(heads[1].label),
      head(heads[2].label, 2),
      head(heads[3].label, 2),
      head(heads[4].label, 2),
    ],
    [
      head(''),
      head(''),
      ...heads
        .slice(2)
        .flatMap((group) => group.columns.map((label) => head(label))),
    ],
    fx.layout.columnNumbers.map((text) => ({
      content: text,
      align: 'center' as const,
      i: true,
      size: 20,
    })),
    [
      { content: '{d.rows[i].number}', size: 20 },
      { content: '{d.rows[i].name}', size: 20 },
      figureCell('{d.rows[i].openingDebitText}'),
      figureCell('{d.rows[i].openingCreditText}'),
      figureCell('{d.rows[i].debitText}'),
      figureCell('{d.rows[i].creditText}'),
      figureCell('{d.rows[i].closingDebitText}'),
      figureCell('{d.rows[i].closingCreditText}'),
    ],
    [
      { content: '{d.rows[i+1].number}', size: 20 },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
    ],
    [
      { content: '', size: 20 },
      { content: fx.layout.totalRow.label, b: true, size: 20 },
      { ...figureCell('{d.total.openingDebitText}'), b: true },
      { ...figureCell('{d.total.openingCreditText}'), b: true },
      { ...figureCell('{d.total.debitText}'), b: true },
      { ...figureCell('{d.total.creditText}'), b: true },
      { ...figureCell('{d.total.closingDebitText}'), b: true },
      { ...figureCell('{d.total.closingCreditText}'), b: true },
    ],
  ];
  const sign = fx.layout.signature;
  const body = [
    table({
      widths: [Math.round(width * 0.55), width - Math.round(width * 0.55)],
      rows: [
        [
          { content: unitBlock(sheet('reportingUnit')), vAlign: 'top' },
          { content: formMark(fx.formLine, fx.issuedLine), vAlign: 'top' },
        ],
      ],
    }),
    para(fx.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    para('Năm {d.period.yearText}', { align: 'center', run: { i: true } }),
    para(sheet('currencyUnit'), {
      align: 'right',
      after: 60,
      run: { size: 22 },
    }),
    table({ widths: w, grid: true, header: true, rows }),
    para(sign.dateLine, { align: 'right', before: 160, run: { i: true } }),
    signatures(
      width,
      sign.signers.map((signer) => signer.title),
      sign.signers.map((signer) => signer.hint),
      700,
    ),
    ...(fx.layout.notesLabel
      ? [para(fx.layout.notesLabel, { before: 80, run: { b: true, size: 20 } })]
      : []),
    ...fx.notes.map((note) =>
      para(note, { before: 40, run: { i: true, size: 20 } }),
    ),
  ];
  return docx(body, A4, 22);
}

/** A statement by the account tree: rows that repeat, the first four period columns. */
async function tree(titleKey: string): Promise<Buffer> {
  const width = A4.width - A4.left - A4.right;
  const w = [width - 2 * 2100, 2100, 2100];
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 22,
  });
  const cell = (tag: string): Cell => ({
    content: tag,
    align: 'right',
    size: 22,
  });
  const body = [
    table({
      widths: [width],
      rows: [
        [
          {
            content: [
              para([
                run(`${sheet('reportingUnit')}: `, { b: true }),
                run('{d.company.name}', { b: true }),
              ]),
              para([run(`${sheet('address')}: `), run('{d.company.address}')]),
              para([run(`${sheet('taxId')}: `), run('{d.company.taxId}')]),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    para(sheet(titleKey), {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    para('{d.period.text}', {
      align: 'center',
      run: { i: true },
    }),
    para(sheet('currencyUnit'), {
      align: 'right',
      after: 60,
      run: { size: 22 },
    }),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [head(sheet('indicator')), head('{d.cols.c1}'), head('{d.cols.c2}')],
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
    para(sheet('datePrinted'), {
      align: 'right',
      before: 160,
      run: { i: true },
    }),
    signatures(
      width,
      [sheet('statementPreparer'), sheet('chiefAccountant'), sheet('director')],
      sheet('signHint'),
      700,
    ),
  ];
  return docx(body, A4, 22);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'phieu-thu-01-tt.docx': await voucher('receipt'),
    'phieu-chi-02-tt.docx': await voucher('payment'),
    // The templates that follow the language of the print (`words.ts`); the ones around them are the law's, in Vietnamese.
    'phieu-ke-toan.docx': await translated(journal),
    'hoa-don-ban.docx': await translated(() => invoice('sales')),
    'hoa-don-mua.docx': await translated(() => invoice('purchase')),
    'b01-dn.docx': await statement('B01'),
    'b02-dn.docx': await statement('B02'),
    'b03-dn-gian-tiep.docx': await statement('B03I'),
    'b03-dn-truc-tiep.docx': await statement('B03D'),
    'b01-tt99-dnklt.docx': await statement('B01KLT'),
    'b02-tt99-dnklt.docx': await statement('B02', 'Mẫu số B 02 – DNKLT'),
    'b03-tt99-dnklt-gian-tiep.docx': await statement(
      'B03I',
      'Mẫu số B 03 – DNKLT',
    ),
    'b03-tt99-dnklt-truc-tiep.docx': await statement(
      'B03D',
      'Mẫu số B 03 – DNKLT',
    ),
    // Thông tư 99, giữa niên độ.
    'b01a-tt99.docx': await interimStatement('b01a'),
    'b02a-tt99.docx': await interimStatement('b02a'),
    'b01b-tt99.docx': await interimStatement('b01b'),
    'b02b-tt99.docx': await interimStatement('b02b'),
    'b03b-tt99.docx': await interimStatement('b03b'),
    'b03a-tt99-gian-tiep.docx': await interimStatement('b03a'),
    'b03a-tt99-truc-tiep.docx': await interimStatement('b03a', 'direct'),
    // Thông tư 133/2016: the second accounting regime's forms, from its own fixtures.
    'phieu-thu-01-tt-133.docx': await voucher('receipt', 'tt133'),
    'phieu-chi-02-tt-133.docx': await voucher('payment', 'tt133'),
    'b01a-dnn.docx': await statement133('B01a'),
    'b01b-dnn.docx': await statement133('B01b'),
    'b01-dnnklt.docx': await statement133('B01KLT'),
    'b01-dnsn.docx': await statement133('B01SN'),
    'b02-dnn.docx': await statement133('B02'),
    'b02-dnsn.docx': await statement133('B02SN'),
    'b03-dnn-gian-tiep.docx': await statement133('B03I'),
    'b03-dnn-truc-tiep.docx': await statement133('B03D'),
    'f01-dnn.docx': await f01(),
    'b09-dnn.docx': await noteForm('b09dnn'),
    'b09-dnnklt.docx': await noteForm('b09dnnklt'),
    'b09-dnsn.docx': await noteForm('b09dnsn'),
    'b09-dn.docx': await noteForm('b09dn'),
    'b09-dnklt.docx': await noteForm('b09dnklt'),
    'b09a-dn.docx': await noteForm('b09aq1'),
    'bang-can-doi-ke-toan.docx': await translated(() =>
      tree('balanceSheetTitle'),
    ),
    'bao-cao-ket-qua-kinh-doanh.docx': await translated(() =>
      tree('profitAndLossTitle'),
    ),
    'bao-cao-luu-chuyen-tien-te.docx': await translated(() =>
      tree('cashFlowTitle'),
    ),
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
