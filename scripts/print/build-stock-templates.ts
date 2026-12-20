/**
 * Writes the three stock forms of the Ministry of Finance, each in the words of Circular 99/2025/TT-BTC and of Circular 133/2016/TT-BTC:
 * Mẫu số 01 - VT (Phiếu nhập kho), 02 - VT (Phiếu xuất kho) and 05 - VT (Biên bản [tổng hợp] kiểm kê vật tư, công cụ, sản phẩm, hàng hóa).
 *
 *   pnpm exec tsx scripts/print/build-stock-templates.ts
 *
 * The words come from `tests/fixtures/circulars/kho/vt-forms.json`, copied from the text layer of the circulars
 * (storage/ui-workflow/kho/luat/); `tests/server/stock-print.test.ts` and `storage/ui-workflow/kho/k2p/doi-chieu.mjs` check them against it.
 * The figures are `d.vt.*` (`server/print/stock-print.ts`).
 *
 * Only these six files and their six lines in `server/print/shipped-templates.ts` are written: the other templates keep their bytes (the
 * zip holds a date, so building them all again would change every file). The forms of a circular keep the head the circular lays down
 * ("Đơn vị", "Bộ phận", "Mẫu số") and never use the page head of `page-head.ts` (print.md, "Đầu trang của chứng từ in").
 * A place the form has and the application has no data for (the deliverer, "theo chứng từ", the quality columns) is left to its dots.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { A4, docx, para, run, table, type Cell, type Page } from './office.js';
import { pageHead } from './page-head.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../server/print/templates');
const SHIPPED = path.join(HERE, '../../server/print/shipped-templates.ts');
const FIXTURE = path.join(
  HERE,
  '../../tests/fixtures/circulars/kho/vt-forms.json',
);

type Regime = 'tt99' | 'tt133';
type FormId = '01-VT' | '02-VT' | '03-VT' | '05-VT';

interface Signer {
  readonly title: string;
  readonly extra?: string;
  readonly hint: string;
}
interface Info {
  readonly dash?: boolean;
  readonly segments?: readonly string[];
  readonly plain?: string;
}
interface FormWords {
  readonly formLine: string;
  readonly title: string;
  readonly layout?: 'numberRight' | 'numberLeft';
  /** Column titles this circular spells differently from the other (TT99 follows the page image: "hoá"). */
  readonly columns?: Record<string, string>;
  readonly numberLabel: string | null;
  /** 03 - VT: the line under the title, and the words that open the board's opinion. */
  readonly subtitle?: string;
  readonly opinion?: string;
  readonly debitLabel?: string;
  readonly creditLabel?: string;
  readonly info: readonly Info[];
  readonly members?: readonly { role: string }[];
  readonly memberSegments?: readonly string[];
  readonly afterMembers?: string;
  readonly signers: readonly Signer[];
}
interface Fixture {
  readonly tt99: Circular;
  readonly tt133: Circular;
  readonly common: {
    readonly cornerLeft: readonly string[];
    readonly dateLabels: readonly string[];
    readonly signedDate: string;
    readonly total: string;
    readonly totalLines: readonly string[];
  } & Record<FormId, unknown>;
}
interface Circular {
  readonly issuedLine: string;
  readonly note: string | null;
  readonly forms: Record<FormId, FormWords>;
}
interface EntryColumns {
  readonly columns: Record<string, string>;
  readonly numbers: readonly string[];
  readonly crossed: readonly string[];
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
const common = fixture.common;
const columnsOf = (form: FormId): EntryColumns =>
  common[form] as unknown as EntryColumns;

/** A4 across, for the count. */
const A4_LANDSCAPE: Page = {
  width: 16838,
  height: 11906,
  landscape: true,
  top: 850,
  right: 850,
  bottom: 850,
  left: 1134,
};

// ------------------------------------------------------------------ pieces

const contentWidth = (page: Page): number =>
  page.width - page.left - page.right;

/** Dots between two stops: a tab with a dotted leader to `position` (twips from the left of the text). */
const dotsLine = (
  parts: readonly { label: string; value?: string; bold?: boolean }[],
  stops: readonly number[],
  size: number,
  tail = '',
  tailBold = false,
  before = 0,
): string => {
  // The dots of a segment run to the next stop, where the next label starts (a left tab); the last segment's dots run to the
  // right edge (a right tab) unless words follow them (the role of a board member).
  const tabs = stops
    .map((stop, index) => {
      const last = index === stops.length - 1 && !tail;
      return `<w:tab w:val="${last ? 'right' : 'left'}" w:leader="dot" w:pos="${stop}"/>`;
    })
    .join('');
  const runs = parts
    .map((part, index) => {
      const label = run(index === 0 ? part.label : ` ${part.label}`, {
        size,
        ...(part.bold ? { b: true } : {}),
      });
      const value = part.value ? run(` ${part.value}`, { size, b: true }) : '';
      return `${label}${value}<w:r><w:tab/></w:r>`;
    })
    .join('');
  const trailing = tail
    ? run(` ${tail}`, { size, ...(tailBold ? { b: true } : {}) })
    : '';
  return `<w:p><w:pPr><w:tabs>${tabs}</w:tabs><w:spacing w:before="${before}" w:after="0" w:line="300" w:lineRule="auto"/></w:pPr>${runs}${trailing}</w:p>`;
};

/** The right edges of `count` segments over `width`, each as wide as its weight says. */
const stopsOf = (weights: readonly number[], width: number): number[] => {
  const total = weights.reduce((a, b) => a + b, 0);
  let at = 0;
  return weights.map((weight) => {
    at += weight;
    return Math.round((at / total) * width);
  });
};

/** The tag an information line puts after a label: what the application has for that place; the others stay dots. */
const VALUES: Record<FormId, Record<string, string>> = {
  '01-VT': {
    'Nhập tại kho:': '{d.vt.warehouse}',
    'địa điểm': '{d.vt.warehouseAddress}',
  },
  '02-VT': {
    '- Lý do xuất kho:': '{d.vt.reason}',
    '- Xuất tại kho (ngăn lô):': '{d.vt.warehouse}',
    'Địa điểm': '{d.vt.warehouseAddress}',
  },
  '03-VT': {
    '- Căn cứ': '{d.vt.basis}',
    số: '{d.vt.basisNo}',
    ngày: '{d.vt.basisDay}',
    tháng: '{d.vt.basisMonth}',
    năm: '{d.vt.basisYear}',
    của: '{d.vt.basisOf}',
  },
  '05-VT': {
    '- Thời điểm kiểm kê': '{d.vt.hour}',
    ngày: '{d.postingDateDay}',
    tháng: '{d.postingDateMonth}',
    năm: '{d.postingDateYear}',
  },
};

/** Relative widths of the segments of a line, by number of segments. */
const WEIGHTS: Record<number, readonly number[]> = {
  1: [1],
  2: [5, 4],
  5: [4, 3, 3, 3, 3],
  6: [6, 3, 3, 3, 3, 6],
};

function infoLine(
  info: Info,
  form: FormId,
  width: number,
  size: number,
  before = 0,
  values: Record<string, string> = VALUES[form],
): string {
  if (info.plain) return para(info.plain, { before, run: { size } });
  const segments = info.segments!;
  const weights = WEIGHTS[segments.length]!;
  return dotsLine(
    segments.map((label) => ({ label, value: values[label] ?? '' })),
    stopsOf(weights, width),
    size,
    '',
    false,
    before,
  );
}

/** Nợ / Có / Số: a label, the value and dots to the right edge of the block. */
const labelled = (
  label: string,
  tag: string,
  width: number,
  size: number,
): string => dotsLine([{ label, value: tag }], [width], size);

/** The signature row: every title, its words under it, and room to sign. */
function signatures(
  width: number,
  signers: readonly Signer[],
  size: number,
  height: number,
): string {
  const each = Math.floor(width / signers.length);
  const cell = (signer: Signer): Cell => ({
    content: [
      para(signer.title, { align: 'center', run: { b: true, size } }),
      ...(signer.extra
        ? [para(signer.extra, { align: 'center', run: { size: size - 2 } })]
        : []),
      para(signer.hint, { align: 'center', run: { i: true, size: size - 2 } }),
    ],
    vAlign: 'top',
  });
  return table({
    widths: signers.map(() => each),
    rows: [signers.map(cell), signers.map(() => ({ content: [para('')] }))],
    rowHeight: height,
  });
}

/** "Ghi chú: Tùy theo …": the word "Ghi chú:" bold, the sentence in italics. */
const noteLine = (note: string, size: number): string => {
  const at = note.indexOf(': ');
  return para(
    [
      run(note.slice(0, at + 1), { b: true, size }),
      run(note.slice(at + 1), { i: true, size }),
    ],
    { before: 240 },
  );
};

/** The corner of the form: "Đơn vị:" the company, "Bộ phận:" dots; the circular's mark at the right. */
function corner(
  circular: Circular,
  words: FormWords,
  width: number,
  size: number,
  department = '',
): string {
  const left = Math.round(width * 0.56);
  const [unitLabel, departmentLabel] = common.cornerLeft;
  return table({
    widths: [left, width - left],
    rows: [
      [
        {
          content: [
            dotsLine(
              [
                {
                  label: unitLabel!,
                  value: '{d.company.name}',
                  bold: true,
                },
              ],
              [left - 140],
              size,
            ),
            dotsLine(
              [{ label: departmentLabel!, bold: true, value: department }],
              [left - 140],
              size,
              '',
              false,
              40,
            ),
          ],
          vAlign: 'top',
        },
        {
          content: [
            para(words.formLine, {
              align: 'center',
              run: { b: true, size: size + 2 },
            }),
            para(circular.issuedLine, {
              align: 'center',
              run: { i: true, size: size - 4 },
            }),
          ],
          vAlign: 'top',
        },
      ],
    ],
  });
}

const dateLine = (size: number): string => {
  const [day, month, year] = common.dateLabels;
  return para(
    `${day} {d.postingDateDay} ${month} {d.postingDateMonth} ${year} {d.postingDateYear}`,
    { align: 'center', run: { i: true, size } },
  );
};

// -------------------------------------------------------- 01 - VT, 02 - VT

/** 02 - VT of a purchase return also names who takes the goods back. */
const RETURN_VALUES: Record<string, string> = {
  ...VALUES['02-VT'],
  '- Họ và tên người nhận hàng:': '{d.vt.receiver}',
  'Địa chỉ (bộ phận)': '{d.vt.receiverPlace}',
};

function entryForm(
  regime: Regime,
  form: '01-VT' | '02-VT',
  values?: Record<string, string>,
  /** A delivery note that prints no money: columns 3 and 4, the "Cộng" amount and the amount in words stay empty. */
  unpriced = false,
): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.forms[form];
  const spec = columnsOf(form);
  const c = { ...spec.columns, ...words.columns };
  const size = 24;
  const small = 22;
  const money = (tag: string): string => (unpriced ? '' : tag);
  const width = contentWidth(A4);
  // The code column is wide enough for "MH004/71" on one line (coordinator 2026-12-20); the name gives up the room.
  const w = [560, 2100, 1900, 800, 900, 900, 1130, width - 8290];
  const head = (text: string, extra: Partial<Cell> = {}): Cell => ({
    content: text,
    align: 'center',
    b: true,
    size: small,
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
  const number = (text: string): Cell => ({
    content: text,
    align: 'center',
    size: small,
  });
  const cross = new Set(spec.crossed);
  const numbers = spec.numbers;
  const x = (key: string): Cell => ({
    content: cross.has(key) ? 'x' : '',
    align: 'center',
    b: true,
    size: small,
  });
  const rows: Cell[][] = [
    [
      merged(c.stt!),
      merged(c.name!),
      merged(c.code!),
      merged(c.uom!),
      head(c.quantity!, { span: 2 }),
      merged(c.rate!),
      merged(c.amount!),
    ],
    [
      carried(),
      carried(),
      carried(),
      carried(),
      head(c.byDocument!),
      head(c.actual!),
      carried(),
      carried(),
    ],
    numbers.map(number),
    [
      { content: '{d.vt.rows[i].no}', align: 'center', size: small },
      { content: '{d.vt.rows[i].name}', size: small },
      { content: '{d.vt.rows[i].code}', align: 'center', size: 18 },
      { content: '{d.vt.rows[i].uom}', align: 'center', size: small },
      {
        content: '{d.vt.rows[i].documentQtyText}',
        align: 'right',
        size: small,
      },
      { content: '{d.vt.rows[i].qtyText}', align: 'right', size: small },
      { content: money('{d.vt.rows[i].rateText}'), align: 'right', size: small },
      { content: money('{d.vt.rows[i].amountText}'), align: 'right', size: small },
    ],
    [
      { content: '{d.vt.rows[i+1].no}', size: small },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
      { content: '' },
    ],
    [
      { content: '' },
      { content: common.total, align: 'center', b: true, size: small },
      x('C'),
      x('D'),
      x('1'),
      x('2'),
      x('3'),
      {
        content: money('{d.vt.totalText}'),
        align: 'right',
        b: true,
        size: small,
      },
    ],
  ];
  const [numberLabel, debitLabel, creditLabel] = [
    words.numberLabel!,
    words.debitLabel!,
    words.creditLabel!,
  ];
  const side = Math.round(width * 0.36);
  const numberBlock =
    words.layout === 'numberRight'
      ? table({
          widths: [width - side, side],
          rows: [
            [
              { content: [para('')] },
              {
                content: [
                  labelled(numberLabel, '{d.number}', side - 140, size),
                  labelled(debitLabel, '{d.vt.debit}', side - 140, size),
                  labelled(creditLabel, '{d.vt.credit}', side - 140, size),
                ],
                vAlign: 'top',
              },
            ],
          ],
        })
      : table({
          widths: [width - side, side],
          rows: [
            [
              {
                content: [
                  dateLine(size),
                  para(
                    [
                      run(`${numberLabel} `, { size }),
                      run('{d.number}', { b: true, size }),
                    ],
                    { align: 'center' },
                  ),
                ],
                vAlign: 'top',
              },
              {
                content: [
                  labelled(debitLabel, '{d.vt.debit}', side - 140, size),
                  labelled(creditLabel, '{d.vt.credit}', side - 140, size),
                ],
                vAlign: 'top',
              },
            ],
          ],
        });
  const body = [
    corner(circular, words, width, size),
    para(words.title, {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    ...(words.layout === 'numberRight' ? [dateLine(size)] : []),
    numberBlock,
    ...words.info.map((info, index) =>
      infoLine(info, form, width, size, index === 0 ? 120 : 0, values),
    ),
    para('', { after: 80 }),
    table({ widths: w, grid: true, header: 3, rows }),
    dotsLine(
      [{ label: common.totalLines[0]!, value: money('{d.vt.totalWords}') }],
      [width],
      size,
      '',
      false,
      140,
    ),
    dotsLine([{ label: common.totalLines[1]!, value: '' }], [width], size),
    para(common.signedDate, {
      align: 'right',
      before: 120,
      run: { i: true, size },
    }),
    signatures(width, words.signers, size, 1300),
    ...(circular.note ? [noteLine(circular.note, 22)] : []),
  ];
  return docx(body, A4, size);
}

// ------------------------------------------------------------------ 03 - VT

/** The record of inspection of what a goods receipt brought: the board and its opinion are left to be written by hand. */
function inspectionForm(regime: Regime): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.forms['03-VT'];
  const spec = columnsOf('03-VT');
  const c = { ...spec.columns, ...words.columns };
  const size = 24;
  const small = 20;
  const width = contentWidth(A4);
  const w = [520, 0, 900, 1100, 700, 1000, 1150, 1150, 900];
  w[1] = width - w.reduce((sum, item) => sum + item, 0);
  const head = (text: string, extra: Partial<Cell> = {}): Cell => ({
    content: text,
    align: 'center',
    b: true,
    size: small,
    ...extra,
  });
  const merged = (text: string): Cell => head(text, { vMerge: 'restart' });
  const carried = (): Cell => ({ content: '', vMerge: 'continue' }) as Cell;
  const value = (tag: string, align: Cell['align'] = 'left'): Cell => ({
    content: tag,
    align,
    size: small,
  });
  const rows: Cell[][] = [
    [
      merged(c.stt!),
      merged(c.name!),
      merged(c.code!),
      merged(c.method!),
      merged(c.uom!),
      merged(c.byDocument!),
      head(c.result!, { span: 2 }),
      merged(c.note!),
    ],
    [
      carried(),
      carried(),
      carried(),
      carried(),
      carried(),
      carried(),
      head(c.right!),
      head(c.wrong!),
      carried(),
    ],
    spec.numbers.map((text) => value(text, 'center')),
    [
      value('{d.vt.inspectionRows[i].no}', 'center'),
      value('{d.vt.inspectionRows[i].name}'),
      value('{d.vt.inspectionRows[i].code}', 'center'),
      // How the goods were checked (all of them or a sample): the application keeps none.
      value(''),
      value('{d.vt.inspectionRows[i].uom}', 'center'),
      value('{d.vt.inspectionRows[i].documentQtyText}', 'right'),
      value('{d.vt.inspectionRows[i].qtyText}', 'right'),
      value('{d.vt.inspectionRows[i].rejectedQtyText}', 'right'),
      value('{d.vt.inspectionRows[i].note}'),
    ],
    [
      value('{d.vt.inspectionRows[i+1].no}'),
      ...Array.from({ length: 8 }, () => value('')),
    ],
  ];
  const memberStops = stopsOf([5, 4, 4], width - 1800);
  const members = words.members!.map((member) =>
    dotsLine(
      words.memberSegments!.map((label) => ({ label, value: '' })),
      memberStops,
      size,
      member.role,
    ),
  );
  const body = [
    corner(circular, words, width, size),
    para(words.title, {
      align: 'center',
      before: 200,
      run: { b: true, size: 30 },
    }),
    para(words.subtitle!, { align: 'center', run: { b: true, size: 26 } }),
    dateLine(size),
    para(
      [
        run(`${words.numberLabel!} `, { size }),
        run('{d.number}', { b: true, size }),
      ],
      { align: 'right' },
    ),
    infoLine(words.info[0]!, '03-VT', width, size, 80),
    infoLine(words.info[1]!, '03-VT', width, size),
    ...members,
    para(words.afterMembers!, { run: { size }, after: 80 }),
    table({ widths: w, grid: true, header: 3, rows }),
    dotsLine(
      [{ label: words.opinion!, value: '' }],
      [width],
      size,
      '',
      false,
      160,
    ),
    dotsLine([{ label: '', value: '' }], [width], size),
    para('', { after: 160 }),
    signatures(width, words.signers, size, 1300),
    ...(circular.note ? [noteLine(circular.note, 22)] : []),
  ];
  return docx(body, A4, size);
}

// ------------------------------------------------------------------ 05 - VT

function countForm(regime: Regime): Promise<Buffer> {
  const circular = fixture[regime];
  const words = circular.forms['05-VT'];
  const spec = columnsOf('05-VT');
  const c = { ...spec.columns, ...words.columns };
  const size = 22;
  const small = 18;
  const width = contentWidth(A4_LANDSCAPE);
  const fixed = [
    580, 0, 1000, 640, 960, 780, 1180, 780, 1180, 700, 1080, 700, 1080, 744,
    744, 744,
  ];
  fixed[1] = width - fixed.reduce((a, b) => a + b, 0);
  const w = fixed;
  const head = (text: string, extra: Partial<Cell> = {}): Cell => ({
    content: text,
    align: 'center',
    b: true,
    size: small,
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
  const sub = (): Cell[] => [c.quantity!, c.amount!].map((text) => head(text));
  const cross = new Set(spec.crossed);
  const x = (key: string): Cell => ({
    content: cross.has(key) ? 'x' : '',
    align: 'center',
    b: true,
    size: small,
  });
  const money = (tag: string): Cell => ({
    content: tag,
    align: 'right',
    b: true,
    size: small,
  });
  const figure = (tag: string): Cell => ({
    content: tag,
    align: 'right',
    size: small,
  });
  const rows: Cell[][] = [
    [
      merged(c.stt!),
      merged(c.name!),
      merged(c.code!),
      merged(c.uom!),
      merged(c.rate!),
      merged(c.book!, 2),
      merged(c.counted!, 2),
      head(c.difference!, { span: 4 }),
      head(c.quality!, { span: 3 }),
    ],
    [
      carried(),
      carried(),
      carried(),
      carried(),
      carried(),
      carried(2),
      carried(2),
      head(c.surplus!, { span: 2 }),
      head(c.shortage!, { span: 2 }),
      merged(c.good!),
      merged(c.poor!),
      merged(c.lost!),
    ],
    [
      carried(),
      carried(),
      carried(),
      carried(),
      carried(),
      ...sub(),
      ...sub(),
      ...sub(),
      ...sub(),
      carried(),
      carried(),
      carried(),
    ],
    spec.numbers.map((text) => ({
      content: text,
      align: 'center' as const,
      size: small,
    })),
    [
      { content: '{d.vt.rows[i].no}', align: 'center', size: small },
      { content: '{d.vt.rows[i].name}', size: small },
      { content: '{d.vt.rows[i].code}', align: 'center', size: small },
      { content: '{d.vt.rows[i].uom}', align: 'center', size: small },
      figure('{d.vt.rows[i].rateText}'),
      figure('{d.vt.rows[i].bookQtyText}'),
      figure('{d.vt.rows[i].bookAmountText}'),
      figure('{d.vt.rows[i].countedQtyText}'),
      figure('{d.vt.rows[i].countedAmountText}'),
      figure('{d.vt.rows[i].surplusQtyText}'),
      figure('{d.vt.rows[i].surplusAmountText}'),
      figure('{d.vt.rows[i].shortageQtyText}'),
      figure('{d.vt.rows[i].shortageAmountText}'),
      // The quality of what was counted (còn tốt, kém phẩm chất, mất phẩm chất): the application keeps none.
      { content: '' },
      { content: '' },
      { content: '' },
    ],
    [
      { content: '{d.vt.rows[i+1].no}', size: small },
      ...Array.from({ length: 15 }, () => ({ content: '' }) as Cell),
    ],
    [
      { content: '' },
      { content: common.total, align: 'center', b: true, size: small },
      x('C'),
      x('D'),
      x('1'),
      x('2'),
      money('{d.vt.bookAmountText}'),
      x('4'),
      money('{d.vt.countedAmountText}'),
      x('6'),
      money('{d.vt.surplusAmountText}'),
      x('8'),
      money('{d.vt.shortageAmountText}'),
      x('10'),
      x('11'),
      x('12'),
    ],
  ];
  const memberStops = stopsOf([5, 5, 5], width - 3300);
  const members = words.members!.map((member) =>
    dotsLine(
      words.memberSegments!.map((label) => ({ label, value: '' })),
      memberStops,
      size,
      member.role,
    ),
  );
  const info = words.info.map((item, index) =>
    infoLine(
      item,
      '05-VT',
      Math.round(width * 0.62),
      size,
      index === 0 ? 160 : 0,
    ),
  );
  const body = [
    // The circular names no place for the warehouse of a count; "Bộ phận" (bộ phận sử dụng) is the one that fits (K2p report).
    corner(circular, words, width, size, '{d.vt.warehouse}'),
    para(words.title, {
      align: 'center',
      before: 160,
      run: { b: true, size: 28 },
    }),
    ...(words.numberLabel
      ? [
          para(
            [
              run(`${words.numberLabel} `, { i: true, size }),
              run('{d.number}', { b: true, size }),
            ],
            { align: 'right' },
          ),
        ]
      : []),
    // `info` is two lines: the time of the count, and the line that opens the board's members.
    info[0]!,
    info[1]!,
    ...members,
    para(words.afterMembers!, { run: { size } }),
    table({ widths: w, grid: true, header: 4, rows }),
    para(common.signedDate, {
      align: 'right',
      before: 160,
      run: { i: true, size },
    }),
    signatures(width, words.signers, size, 1100),
    ...(circular.note ? [noteLine(circular.note, 20)] : []),
  ];
  return docx(body, A4_LANDSCAPE, size);
}

// ------------------------------------------------------------ opening stock

/**
 * The opening stock is no count (the circular's 05 - VT is a record of counting), so it is not printed on it: it gets the application's
 * standard sheet of a document (the head of the company, the title, the number and date, a ruled table, the total), one file for both
 * regimes because it carries no circular's words.
 */
function openingForm(): Promise<Buffer> {
  const width = contentWidth(A4);
  const small = 20;
  const w = [560, 1200, 0, 1700, 800, 1000, 1200, 1400];
  w[2] = width - w.reduce((sum, item) => sum + item, 0);
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    size: small,
  });
  const cell = (
    tag: string,
    align: 'left' | 'center' | 'right' = 'left',
  ): Cell => ({ content: `{d.vt.rows[i].${tag}}`, align, size: small });
  const empty = (index: number): Cell => ({
    content: index === 0 ? '{d.vt.rows[i+1].no}' : '',
    size: small,
  });
  const body = [
    ...pageHead(width, {
      taxId: 'Mã số thuế',
      address: 'Địa chỉ',
      phone: 'Điện thoại',
      email: 'Email',
      website: 'Website',
    }),
    para('Phiếu nhập tồn đầu kỳ', {
      align: 'center',
      before: 200,
      run: { b: true, size: 30, caps: true },
    }),
    para(
      [
        run('Số: '),
        run('{d.number}', { b: true }),
        run(
          '    Ngày {d.postingDateDay} tháng {d.postingDateMonth} năm {d.postingDateYear}',
        ),
      ],
      { align: 'center', after: 160 },
    ),
    table({
      widths: w,
      grid: true,
      header: true,
      rows: [
        [
          head('STT'),
          head('Mã hàng'),
          head('Tên mặt hàng'),
          head('Kho'),
          head('Đơn vị tính'),
          head('Số lượng'),
          head('Đơn giá'),
          head('Thành tiền'),
        ],
        [
          cell('no', 'center'),
          cell('code', 'center'),
          cell('name'),
          cell('warehouse'),
          cell('uom', 'center'),
          cell('qtyText', 'right'),
          cell('rateText', 'right'),
          cell('amountText', 'right'),
        ],
        [0, 1, 2, 3, 4, 5, 6, 7].map(empty),
        [
          {
            content: 'Cộng',
            align: 'right',
            b: true,
            size: small,
            span: 7,
          },
          {
            content: '{d.vt.totalText}',
            align: 'right',
            b: true,
            size: small,
          },
        ],
      ],
    }),
  ];
  return docx(body, A4, 22);
}

// -------------------------------------------------------------------- main

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {
    'phieu-nhap-kho-01-vt.docx': await entryForm('tt99', '01-VT'),
    'phieu-xuat-kho-02-vt.docx': await entryForm('tt99', '02-VT'),
    'bien-ban-kiem-ke-05-vt.docx': await countForm('tt99'),
    'phieu-nhap-kho-01-vt-133.docx': await entryForm('tt133', '01-VT'),
    'phieu-xuat-kho-02-vt-133.docx': await entryForm('tt133', '02-VT'),
    'bien-ban-kiem-ke-05-vt-133.docx': await countForm('tt133'),
    'bien-ban-kiem-nghiem-03-vt.docx': await inspectionForm('tt99'),
    'bien-ban-kiem-nghiem-03-vt-133.docx': await inspectionForm('tt133'),
    'openingStock-chuan.docx': await openingForm(),
    'phieu-xuat-tra-hang-02-vt.docx': await entryForm(
      'tt99',
      '02-VT',
      RETURN_VALUES,
    ),
    'phieu-xuat-tra-hang-02-vt-133.docx': await entryForm(
      'tt133',
      '02-VT',
      RETURN_VALUES,
    ),
    // The delivery note (Bán hàng, dot 2): the same 02 - VT with the customer as the receiver, with and without the money.
    'phieu-xuat-giao-hang-02-vt.docx': await entryForm('tt99', '02-VT', RETURN_VALUES),
    'phieu-xuat-giao-hang-02-vt-133.docx': await entryForm('tt133', '02-VT', RETURN_VALUES),
    'phieu-xuat-giao-hang-khong-gia-02-vt.docx': await entryForm('tt99', '02-VT', RETURN_VALUES, true),
    'phieu-xuat-giao-hang-khong-gia-02-vt-133.docx': await entryForm('tt133', '02-VT', RETURN_VALUES, true),
  };
  // File names on the command line write only those: the zip holds a date, so writing a file again changes its bytes.
  const only = process.argv.slice(2);
  if (only.length)
    for (const name of Object.keys(files))
      if (!only.includes(name)) delete files[name];
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(OUT, name), content);
    console.log(name, content.length);
  }
  // Put them into `shipped-templates.ts` and leave every other line as it is.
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
