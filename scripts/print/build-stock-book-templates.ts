/**
 * Writes the three stock books of the Ministry of Finance, each in the words of Circular 99/2025/TT-BTC and of Circular 133/2016/TT-BTC:
 * the thẻ kho (S12-DN, S08-DNN), the sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (S10-DN, S06-DNN) and the bảng tổng hợp chi tiết
 * (S11-DN, S07-DNN).
 *
 *   pnpm exec tsx scripts/print/build-stock-book-templates.ts
 *
 * The words come from `tests/fixtures/circulars/kho/so-kho-forms.json`, copied from the page images of Circular 99 and the text layer of
 * Circular 133 (storage/ui-workflow/kho/luat/); `tests/server/stock-book-print.test.ts` checks the built files against it and
 * `storage/ui-workflow/kho/k3/doi-chieu-mau-in.mjs` checks it against the circulars. The figures are `d.sb.*`
 * (`server/print/stock-book-data.ts`). A place the form has and the application has no data for (the day the card was made, the
 * sheet number, the pages of the book, the accountant's confirmation) is left to its dots.
 *
 * Only these six files and their six lines in `server/print/shipped-templates.ts` are written: the other templates keep their bytes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { A4, docx, para, run, table, type Cell, type Page } from './office.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../server/print/templates');
const SHIPPED = path.join(HERE, '../../server/print/shipped-templates.ts');
const FIXTURE = path.join(
  HERE,
  '../../tests/fixtures/circulars/kho/so-kho-forms.json',
);

type Regime = 'tt99' | 'tt133';

interface Signer {
  readonly title: string;
  readonly hint: string;
}
interface Circular {
  readonly issuedLine: string;
  readonly corner: readonly [string, string];
  readonly signedDate: string;
  readonly signers: readonly Signer[];
  readonly note: string | null;
  readonly card: {
    readonly formLine: string;
    readonly title: string;
    readonly madeBy: string;
    readonly sheet: string;
    readonly info: readonly [string, string, string];
    readonly columns: Record<string, string>;
    readonly letters: readonly string[];
    readonly totalLabel: string;
    readonly crossed: readonly string[];
    readonly footer: readonly string[];
  };
  readonly book: {
    readonly formLine: string;
    readonly title: string;
    readonly year: string;
    readonly accountLine: readonly [string, string];
    readonly itemLine: string;
    readonly uomLine: string;
    readonly columns: Record<string, string>;
    readonly letters: readonly string[];
    readonly openingLabel: string;
    readonly totalLabel: string;
    readonly crossed: readonly string[];
    readonly footer: readonly string[];
  };
  readonly summary: {
    readonly formLine: string;
    readonly title: readonly [string, string];
    readonly accountLine: string;
    readonly monthLine: readonly [string, string];
    readonly columns: Record<string, string>;
    readonly letters: readonly string[];
    readonly totalLabel: string;
  };
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<
  Regime,
  Circular
>;

/** A4 across, for the book of twelve columns. */
const A4_LANDSCAPE: Page = {
  width: 16838,
  height: 11906,
  landscape: true,
  top: 850,
  right: 850,
  bottom: 850,
  left: 1134,
};

const SIZE = 24;
const SMALL = 22;
const contentWidth = (page: Page): number =>
  page.width - page.left - page.right;

/** "Label: value ……………": a bold label, the value and dots to the right edge of the block. */
const fillLine = (
  label: string,
  value: string,
  width: number,
  options: { bold?: boolean; before?: number; align?: 'left' | 'right' } = {},
): string =>
  para(
    [
      run(label, { size: SIZE, ...(options.bold ? { b: true } : {}) }),
      value ? run(` ${value}`, { size: SIZE, b: true }) : '',
    ],
    {
      dotTab: width,
      before: options.before ?? 0,
      ...(options.align ? { align: options.align } : {}),
    },
  );

/** The corner: "Đơn vị:" the company and "Địa chỉ:" its address; the circular's mark at the right. */
function corner(circular: Circular, formLine: string, width: number): string {
  const left = Math.round(width * 0.46);
  const [unit, address] = circular.corner;
  return table({
    widths: [left, width - left],
    rows: [
      [
        {
          content: [
            fillLine(unit, '{d.company.name}', left - 140, { bold: true }),
            fillLine(address, '{d.company.address}', left - 140, {
              bold: true,
              before: 40,
            }),
          ],
          vAlign: 'top',
        },
        {
          content: [
            para(formLine, {
              align: 'center',
              run: { b: true, size: SIZE + 2 },
            }),
            para(circular.issuedLine, {
              align: 'center',
              run: { i: true, size: SMALL - 2 },
            }),
          ],
          vAlign: 'top',
        },
      ],
    ],
  });
}

/** The date line and the signers under the table. */
function signatures(circular: Circular, width: number): string[] {
  const each = Math.floor(width / circular.signers.length);
  const cell = (signer: Signer): Cell => ({
    content: [
      para(signer.title, { align: 'center', run: { b: true, size: SIZE } }),
      para(signer.hint, {
        align: 'center',
        run: { i: true, size: SIZE - 2 },
      }),
    ],
    vAlign: 'top',
  });
  return [
    para(circular.signedDate, {
      align: 'right',
      before: 240,
      run: { i: true, size: SIZE - 2 },
    }),
    table({
      widths: circular.signers.map(() => each),
      rows: [circular.signers.map(cell), circular.signers.map(() => ({ content: [para('')] }))],
      rowHeight: 900,
    }),
    ...(circular.note ? [noteLine(circular.note)] : []),
  ];
}

/** "Ghi chú: Đối với …": the word "Ghi chú:" bold, the sentence in italics. */
function noteLine(note: string): string {
  const at = note.indexOf(': ');
  return para(
    [
      run(note.slice(0, at + 1), { b: true, size: SIZE }),
      run(note.slice(at + 1), { i: true, size: SIZE }),
    ],
    { before: 240 },
  );
}

const footerLines = (lines: readonly string[]): string[] =>
  lines.map((line, index) =>
    para(line, { before: index === 0 ? 200 : 0, run: { size: SIZE } }),
  );

const head = (text: string, extra: Partial<Cell> = {}): Cell => ({
  content: text,
  align: 'center',
  b: true,
  size: SMALL,
  ...extra,
});
const merged = (text: string, span = 1): Cell =>
  head(text, { vMerge: 'restart', ...(span > 1 ? { span } : {}) });
const carried = (span = 1): Cell =>
  ({
    content: '',
    vMerge: 'continue',
    ...(span > 1 ? { span } : {}),
  }) as Cell;
const letter = (text: string): Cell => ({
  content: text,
  align: 'center',
  size: SMALL,
});
const blank = (): Cell => ({ content: '' });
const value = (tag: string, align: Cell['align'] = 'right'): Cell => ({
  content: tag,
  align,
  size: SMALL,
});
const total = (text: string, align: Cell['align'] = 'right'): Cell => ({
  content: text,
  align,
  b: true,
  size: SMALL,
});

// ------------------------------------------------------------------ the card

function cardForm(regime: Regime): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.card;
  const c = words.columns;
  const width = contentWidth(A4);
  const widths = [520, 1250, 1100, 1100, 1400, 1250, 780, 780, 780];
  widths.push(width - widths.reduce((a, b) => a + b, 0));
  const cross = new Set(words.crossed);
  const letters = words.letters;
  const x = (key: string): Cell => total(cross.has(key) ? 'x' : '', 'center');
  const rows: Cell[][] = [
    [
      merged(c.no!),
      merged(c.date!),
      head(c.voucher!, { span: 2 }),
      merged(c.description!),
      merged(c.moved!),
      head(c.quantity!, { span: 3 }),
      merged(c.confirm!),
    ],
    [
      carried(),
      carried(),
      head(c.in!),
      head(c.out!),
      carried(),
      carried(),
      head(c.in!),
      head(c.out!),
      head(c.balance!),
      carried(),
    ],
    letters.map(letter),
    [
      value('{d.sb.rows[i].no}', 'center'),
      value('{d.sb.rows[i].dateText}', 'center'),
      value('{d.sb.rows[i].inNo}', 'center'),
      value('{d.sb.rows[i].outNo}', 'center'),
      value('{d.sb.rows[i].description}', 'left'),
      value('{d.sb.rows[i].movedText}', 'center'),
      value('{d.sb.rows[i].inQtyText}'),
      value('{d.sb.rows[i].outQtyText}'),
      value('{d.sb.rows[i].qtyText}'),
      blank(),
    ],
    [
      { content: '{d.sb.rows[i+1].no}', size: SMALL },
      ...Array.from({ length: 9 }, blank),
    ],
    [
      blank(),
      blank(),
      blank(),
      blank(),
      total(words.totalLabel, 'left'),
      x('F'),
      total('{d.sb.total.inQtyText}'),
      total('{d.sb.total.outQtyText}'),
      total('{d.sb.total.qtyText}'),
      x('G'),
    ],
  ];
  const [name, uom, code] = words.info;
  const body = [
    corner(circular, words.formLine, width),
    para(words.title, {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    para(`${words.madeBy}....................`, {
      align: 'center',
      run: { size: SIZE },
    }),
    para(`${words.sheet}..............................`, {
      align: 'center',
      run: { size: SIZE },
    }),
    fillLine(name, '{d.sb.itemName}', width, { before: 160 }),
    fillLine(uom, '{d.sb.uom}', width),
    fillLine(code, '{d.sb.itemCode}', width),
    para('', { after: 80 }),
    table({ widths, grid: true, header: 3, rows }),
    ...footerLines(words.footer),
    ...signatures(circular, width),
  ];
  return docx(body, A4, SIZE);
}

// ------------------------------------------------------------------ the book

function bookForm(regime: Regime): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.book;
  const c = words.columns;
  const width = contentWidth(A4_LANDSCAPE);
  const widths = [1650, 1200, 2300, 900, 1100, 900, 1350, 900, 1350, 900, 1350];
  widths.push(width - widths.reduce((a, b) => a + b, 0));
  const empty = (): Cell[] => Array.from({ length: 12 }, blank);
  const rows: Cell[][] = [
    [
      head(c.voucher!, { span: 2 }),
      merged(c.description!),
      merged(c.counter!),
      merged(c.rate!),
      head(c.in!, { span: 2 }),
      head(c.out!, { span: 2 }),
      head(c.balance!, { span: 2 }),
      merged(c.note!),
    ],
    [
      head(c.number!),
      head(c.date!),
      carried(),
      carried(),
      carried(),
      head(c.quantity!),
      head(c.amount!),
      head(c.quantity!),
      head(c.amount!),
      head(c.quantity!),
      head(c.amount!),
      carried(),
    ],
    words.letters.map(letter),
    // The opening balance of the book, then a line for each voucher and each month's total.
    [
      blank(),
      blank(),
      total(words.openingLabel, 'left'),
      blank(),
      blank(),
      blank(),
      blank(),
      blank(),
      blank(),
      value('{d.sb.opening.qtyText}'),
      value('{d.sb.opening.valueText}'),
      blank(),
    ],
    [
      value('{d.sb.rows[i].no}', 'center'),
      value('{d.sb.rows[i].dateText}', 'center'),
      value('{d.sb.rows[i].description}', 'left'),
      value('{d.sb.rows[i].counter}', 'center'),
      value('{d.sb.rows[i].rateText}'),
      value('{d.sb.rows[i].inQtyText}'),
      value('{d.sb.rows[i].inValueText}'),
      value('{d.sb.rows[i].outQtyText}'),
      value('{d.sb.rows[i].outValueText}'),
      value('{d.sb.rows[i].qtyText}'),
      value('{d.sb.rows[i].valueText}'),
      blank(),
    ],
    [{ content: '{d.sb.rows[i+1].no}', size: SMALL }, ...empty().slice(1)],
  ];
  const [account, warehouse] = words.accountLine;
  const body = [
    corner(circular, words.formLine, width),
    para(words.title, {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    para(`${words.year} {d.sb.yearText}`, {
      align: 'center',
      run: { i: true, size: SIZE },
    }),
    para(
      [
        run(`${account} `, { b: true, size: SIZE }),
        run('{d.sb.accountText}', { b: true, size: SIZE }),
        run(`   ${warehouse} `, { b: true, size: SIZE }),
        run('{d.sb.warehouse}', { b: true, size: SIZE }),
      ],
      { align: 'center' },
    ),
    fillLine(words.itemLine, '{d.sb.itemName}', width, { before: 60 }),
    para(
      [run(`${words.uomLine} `, { i: true, size: SIZE }), run('{d.sb.uom}', { b: true, size: SIZE })],
      { align: 'right', after: 80 },
    ),
    table({ widths, grid: true, header: 3, rows }),
    ...footerLines(words.footer),
    ...signatures(circular, width),
  ];
  return docx(body, A4_LANDSCAPE, SIZE);
}

// ---------------------------------------------------------------- the summary

function summaryForm(regime: Regime): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.summary;
  const c = words.columns;
  const width = contentWidth(A4);
  const widths = [700, width - 5700, 1250, 1250, 1250, 1250];
  const rows: Cell[][] = [
    [merged(c.no!), merged(c.name!), head(c.amount!, { span: 4 })],
    [
      carried(),
      carried(),
      head(c.opening!),
      head(c.in!),
      head(c.out!),
      head(c.closing!),
    ],
    words.letters.map(letter),
    [
      value('{d.sb.rows[i].no}', 'center'),
      value('{d.sb.rows[i].name}', 'left'),
      value('{d.sb.rows[i].openingText}'),
      value('{d.sb.rows[i].inText}'),
      value('{d.sb.rows[i].outText}'),
      value('{d.sb.rows[i].closingText}'),
    ],
    [
      { content: '{d.sb.rows[i+1].no}', size: SMALL },
      ...Array.from({ length: 5 }, blank),
    ],
    [
      blank(),
      total(words.totalLabel, 'center'),
      total('{d.sb.total.openingText}'),
      total('{d.sb.total.inText}'),
      total('{d.sb.total.outText}'),
      total('{d.sb.total.closingText}'),
    ],
  ];
  const [month, year] = words.monthLine;
  const body = [
    corner(circular, words.formLine, width),
    para(words.title[0], {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    para(words.title[1], { align: 'center', run: { b: true, size: 30 } }),
    para(`${words.accountLine} {d.sb.accountText}`, {
      align: 'center',
      run: { b: true, size: SIZE },
    }),
    para(`${month} {d.sb.monthText} ${year} {d.sb.yearText}`, {
      align: 'center',
      after: 120,
      run: { b: true, size: SIZE },
    }),
    table({ widths, grid: true, header: 3, rows }),
    ...signatures(circular, width),
  ];
  return docx(body, A4, SIZE);
}

// -------------------------------------------------------------------- main

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'the-kho-s12-dn.docx': await cardForm('tt99'),
    'the-kho-s08-dnn.docx': await cardForm('tt133'),
    'so-chi-tiet-s10-dn.docx': await bookForm('tt99'),
    'so-chi-tiet-s06-dnn.docx': await bookForm('tt133'),
    'bang-tong-hop-s11-dn.docx': await summaryForm('tt99'),
    'bang-tong-hop-s07-dnn.docx': await summaryForm('tt133'),
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(OUT, name), content);
    console.log(name, content.length);
  }
  // Put the six into `shipped-templates.ts` and leave every other line as it is.
  const source = readFileSync(SHIPPED, 'utf8').split('\n');
  const mine = new Set(Object.keys(files));
  const kept = source.filter((line) => {
    const name = /^ {2}'([^']+\.docx)':/u.exec(line)?.[1];
    return !(name && mine.has(name));
  });
  const end = kept.lastIndexOf('};');
  const lines = Object.entries(files).map(
    ([name, content]) => `  '${name}': '${content.toString('base64')}',`,
  );
  kept.splice(end, 0, ...lines);
  writeFileSync(SHIPPED, kept.join('\n'));
}

await main();
