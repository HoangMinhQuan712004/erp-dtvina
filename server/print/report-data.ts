import { INTERIM_CONDENSED } from '../accounting/financial/tt99-interim-rows.js';
import {
  TT133_ALL_TEMPLATES,
  TT99_ALL_TEMPLATES,
  type StatutoryReport,
} from '../accounting/financial/template.js';
import type { TrialBalanceResult } from '../accounting/reports/trial-balance.js';
import type { TemplateResult } from '../accounting/financial/engine.js';
import type { StatementResult } from '../accounting/financial/statements.js';
import type { TagInfo } from './dto.js';
import type { PrintLanguage } from './language.js';
import { sheetWord } from './sheet-words.js';
import { dateParts, numberText, statementText } from './format.js';
import { BUYING_MONTH_REPORT, buyingMonthTags } from './buying-month-data.js';
import { JOURNAL_TARGETS, journalTags } from './buying-journal-data.js';
import { FX_BOOK_TARGETS, fxBookTags } from './fx-book-data.js';
import { STOCK_BOOK_TARGETS, stockBookTags } from './stock-book-data.js';
import { NOTE_FORMS } from '../accounting/notes/note-forms.js';
import {
  noteFrameworkOf,
  noteReportKey,
} from '../accounting/notes/note-types.js';
import {
  NOTE_SOURCES,
  type NoteView,
} from '../accounting/notes/note-service.js';

/**
 * The reports that can be printed from a template (`.agents/rules/print.md`, "Báo cáo"): the three statements of
 * Thông tư 99 (B01-DN, B02-DN, B03-DN) and the three statements by the account tree. Each has a key, the way its figures
 * are asked for, and the tags a template may name.
 */

export interface ReportTarget {
  /** `tt99.b01`, `tt99.b02`, `tt99.b03`, `balanceSheet`, `profitAndLoss`, `cashFlow`. */
  readonly key: string;
  /** The translation key of the report's name. */
  readonly titleKey: string;
  /** `tt99` and `tt133`: a statutory statement of the circular; `f01`: the trial balance of Circular 133; `tree`: by the account tree. */
  /** `note`: the Thuyết minh (B09) of one saved note, asked for by `filters.noteId`. */
  readonly kind:
    | 'tt99'
    | 'tt133'
    | 'f01'
    | 'tree'
    | 'note'
    | 'stock'
    | 'buying'
    | 'journal'
    | 'fxBook';
}

export const REPORT_TARGETS: readonly ReportTarget[] = [
  // The merged 02/TNDN of the buying lists of a month (buying-month-data.ts), read with `purchasing.reports`.
  {
    key: BUYING_MONTH_REPORT,
    titleKey: 'print.reports.buyingListMonth',
    kind: 'buying',
  },
  // The purchase journal S03a3 (buying-journal-data.ts): a book of the accounting reports, on the form of the company's circular.
  ...JOURNAL_TARGETS.map(({ key, titleKey }): ReportTarget => ({
    key,
    titleKey,
    kind: 'journal',
  })),
  // The books of settlements in a foreign currency (fx-book-data.ts): S32-DN, S33-DN, S13-DNN, S14-DNN, read with `accounting.reports`.
  ...FX_BOOK_TARGETS.map(({ key, titleKey }): ReportTarget => ({
    key,
    titleKey,
    kind: 'fxBook',
  })),
  // The stock books of the circulars (K3): thẻ kho, sổ chi tiết and bảng tổng hợp, read with `stock.ledger` (not `accounting.reports`).
  ...STOCK_BOOK_TARGETS.map(({ key, titleKey }): ReportTarget => ({
    key,
    titleKey,
    kind: 'stock',
  })),
  { key: 'tt99.b01', titleKey: 'print.reports.b01', kind: 'tt99' },
  { key: 'tt99.b02', titleKey: 'print.reports.b02', kind: 'tt99' },
  { key: 'tt99.b03', titleKey: 'print.reports.b03', kind: 'tt99' },
  { key: 'tt99.b01klt', titleKey: 'print.reports.tt99b01klt', kind: 'tt99' },
  { key: 'tt99.b02klt', titleKey: 'print.reports.tt99b02klt', kind: 'tt99' },
  { key: 'tt99.b03klt', titleKey: 'print.reports.tt99b03klt', kind: 'tt99' },
  { key: 'tt99.b01a', titleKey: 'print.reports.tt99b01a', kind: 'tt99' },
  { key: 'tt99.b02a', titleKey: 'print.reports.tt99b02a', kind: 'tt99' },
  { key: 'tt99.b03a', titleKey: 'print.reports.tt99b03a', kind: 'tt99' },
  { key: 'tt99.b01b', titleKey: 'print.reports.tt99b01b', kind: 'tt99' },
  { key: 'tt99.b02b', titleKey: 'print.reports.tt99b02b', kind: 'tt99' },
  { key: 'tt99.b03b', titleKey: 'print.reports.tt99b03b', kind: 'tt99' },
  { key: 'tt133.b01a', titleKey: 'print.reports.tt133b01a', kind: 'tt133' },
  { key: 'tt133.b01b', titleKey: 'print.reports.tt133b01b', kind: 'tt133' },
  { key: 'tt133.b01klt', titleKey: 'print.reports.tt133b01klt', kind: 'tt133' },
  { key: 'tt133.b01sn', titleKey: 'print.reports.tt133b01sn', kind: 'tt133' },
  { key: 'tt133.b02', titleKey: 'print.reports.tt133b02', kind: 'tt133' },
  { key: 'tt133.b02sn', titleKey: 'print.reports.tt133b02sn', kind: 'tt133' },
  { key: 'tt133.b03', titleKey: 'print.reports.tt133b03', kind: 'tt133' },
  { key: 'tt133.f01', titleKey: 'print.reports.tt133f01', kind: 'f01' },
  { key: 'tt133.b09dnn', titleKey: 'print.reports.tt133b09dnn', kind: 'note' },
  {
    key: 'tt133.b09dnnklt',
    titleKey: 'print.reports.tt133b09dnnklt',
    kind: 'note',
  },
  {
    key: 'tt133.b09dnsn',
    titleKey: 'print.reports.tt133b09dnsn',
    kind: 'note',
  },
  { key: 'tt99.b09dn', titleKey: 'print.reports.tt99b09dn', kind: 'note' },
  { key: 'tt99.b09a', titleKey: 'print.reports.tt99b09a', kind: 'note' },
  {
    key: 'tt99.b09dnklt',
    titleKey: 'print.reports.tt99b09dnklt',
    kind: 'note',
  },
  { key: 'balanceSheet', titleKey: 'print.reports.balanceSheet', kind: 'tree' },
  {
    key: 'profitAndLoss',
    titleKey: 'print.reports.profitAndLoss',
    kind: 'tree',
  },
  { key: 'cashFlow', titleKey: 'print.reports.cashFlow', kind: 'tree' },
];

export const reportTarget = (key: string): ReportTarget | undefined =>
  REPORT_TARGETS.find((target) => target.key === key);

/** The tree reports show at most this many period columns on the page. */
export const TREE_COLUMNS = 4;

const TT99_KEY: Readonly<Record<string, readonly string[]>> = {
  'tt99.b01': ['B01'],
  'tt99.b02': ['B02'],
  'tt99.b03': ['B03I', 'B03D'],
  'tt99.b01klt': ['B01KLT'],
  'tt99.b02klt': ['B02'],
  'tt99.b03klt': ['B03I', 'B03D'],
  'tt99.b01a': ['B01'],
  'tt99.b02a': ['B02'],
  'tt99.b03a': ['B03I', 'B03D'],
  'tt99.b01b': ['B01'],
  'tt99.b02b': ['B02'],
  'tt99.b03b': ['B03I', 'B03D'],
  'tt133.b01a': ['B01a'],
  'tt133.b01b': ['B01b'],
  'tt133.b01klt': ['B01KLT'],
  'tt133.b01sn': ['B01SN'],
  'tt133.b02': ['B02'],
  'tt133.b02sn': ['B02SN'],
  'tt133.b03': ['B03I', 'B03D'],
};

/** The indicator codes (`ms_100`, …) of a statement, over every method it has. */
function indicatorCodes(key: string): string[] {
  const codes = new Set<string>();
  // A condensed interim form prints its own few lines.
  if (key === 'tt99.b01b' || key === 'tt99.b02b' || key === 'tt99.b03b')
    return INTERIM_CONDENSED[key.slice(5) as 'b01b'].flatMap((line) =>
      line.code ? [`ms_${line.code}`] : [],
    );
  const seeds = key.startsWith('tt133.')
    ? TT133_ALL_TEMPLATES
    : TT99_ALL_TEMPLATES;
  for (const seed of seeds)
    if (TT99_KEY[key]?.includes(seed.key))
      for (const row of seed.rows)
        if (row.referenceCode.startsWith('ms_')) codes.add(row.referenceCode);
  return [...codes];
}

const tag = (
  path: string,
  example: string,
  kind = 'text',
  titleKey: string | null = null,
): TagInfo => ({ tag: `{d.${path}}`, kind, titleKey, example });

/** The tags of a report, for the upload check and the "Thẻ dữ liệu" screen. */
export function reportTags(key: string): TagInfo[] {
  const target = reportTarget(key);
  if (!target) return [];
  if (target.kind === 'stock') return stockBookTags(key);
  if (target.kind === 'buying') return buyingMonthTags();
  if (target.kind === 'journal') return journalTags();
  if (target.kind === 'fxBook') return fxBookTags(key);
  const common: TagInfo[] = [
    tag('period.yearText', '2026'),
    ...(/^tt99\.b0[123][ab]$/u.test(key)
      ? [tag('period.quarterText', 'II')]
      : []),
    tag('period.curLabel', 'Số cuối năm'),
    tag('period.prevLabel', 'Số đầu năm'),
    tag('period.startText', '01/01/2026', 'date'),
    tag('period.endText', '31/12/2026', 'date'),
    tag('period.text', 'Từ ngày 01/01/2026 đến ngày 31/12/2026'),
    tag('currency', 'VND'),
    tag('currencyName', 'Đồng'),
    tag('typeTitle', 'Báo cáo tình hình tài chính'),
  ];
  if (target.kind === 'note') return [...common, ...noteTags(key)];
  if (target.kind === 'f01') {
    const rows: TagInfo[] = [
      'number',
      'name',
      'openingDebitText',
      'openingCreditText',
      'debitText',
      'creditText',
      'closingDebitText',
      'closingCreditText',
    ].map((field) => ({
      ...tag(`rows[i].${field}`, field === 'name' ? 'Tiền mặt' : '1.250.000'),
      line: 'rows',
    }));
    const total = [
      'openingDebitText',
      'openingCreditText',
      'debitText',
      'creditText',
      'closingDebitText',
      'closingCreditText',
    ].map((field) => tag(`total.${field}`, '1.250.000'));
    return [...common, ...rows, ...total];
  }
  if (target.kind === 'tt99' || target.kind === 'tt133') {
    const own: TagInfo[] = [tag('method.value', 'indirect', 'choice')];
    for (const code of indicatorCodes(key)) {
      own.push(
        tag(`${code}.cur`, '1250000', 'number'),
        tag(`${code}.prev`, '980000', 'number'),
        tag(`${code}.curText`, '1.250.000'),
        tag(`${code}.prevText`, '980.000'),
      );
      // The interim forms with the year to date beside the quarter.
      if (/^tt99\.b0(2a|2b|3b)$/u.test(key))
        own.push(
          tag(`${code}.ytd`, '2250000', 'number'),
          tag(`${code}.ytdPrev`, '1980000', 'number'),
          tag(`${code}.ytdText`, '2.250.000'),
          tag(`${code}.ytdPrevText`, '1.980.000'),
        );
    }
    return [...common, ...own];
  }
  const rows: TagInfo[] = [
    { ...tag('rows[i].label', 'Tiền mặt'), line: 'rows' },
    { ...tag('rows[i].number', '111'), line: 'rows' },
    { ...tag('rows[i].labelIndented', '   Tiền mặt'), line: 'rows' },
    { ...tag('rows[i].totalText', '1.250.000'), line: 'rows' },
  ];
  for (let at = 1; at <= TREE_COLUMNS; at += 1) {
    rows.push({ ...tag(`rows[i].v${at}Text`, '1.250.000'), line: 'rows' });
    rows.push({ ...tag(`cols.c${at}`, 'Quý 1/2026') });
  }
  return [...common, ...rows];
}

interface ColumnLike {
  readonly key: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

const ISO_DATE = /\d{4}-\d{2}-\d{2}/gu;

/** A column's title from the engine as people read it: every `2026-12-31` in it as `31/12/2026`, `~` as a dash. */
export function readableLabel(label: string): string {
  return label
    .replace(ISO_DATE, (iso) => dateParts(iso)?.text ?? iso)
    .replace(/\s*~\s*/gu, ' - ');
}

/**
 * The two column titles of a statement of Thông tư 99 (`docs/design/accounting-fields/gd2-bao-cao.md`, section 6): "Số
 * cuối năm" and "Số đầu năm" for B01, "Năm nay" and "Năm trước" for B02 and B03. The engine's own titles are the dates
 * of the columns, which are for the screen's header and not for a form the tax office reads.
 */
export function tt99ColumnTitles(
  report: StatutoryReport,
  // The second column of the three statements is always the form's own: a comparison with another period is not a title of the circular.
  _compareWith?: string,
): { readonly cur: string; readonly prev: string } {
  return report.startsWith('b01')
    ? { cur: 'Số cuối năm', prev: 'Số đầu năm' }
    : { cur: 'Năm nay', prev: 'Năm trước' };
}

function periodOf(
  columns: readonly ColumnLike[],
  asAt: boolean,
  titles?: { readonly cur: string; readonly prev: string },
  language?: PrintLanguage,
  columnLabels?: Readonly<Record<string, string>>,
) {
  const first = columns[0];
  const second = columns[1];
  const start = dateParts(first?.from)?.text ?? '';
  const end = dateParts(first?.to)?.text ?? '';
  return {
    // "Năm 2026" of the forms of a year (Circular 133 writes "Năm..."): the year the last day of the first column falls in.
    yearText: end.slice(-4),
    curLabel:
      titles?.cur ??
      (first && columnLabels?.[first.key]) ??
      readableLabel(first?.label ?? ''),
    // A form's second title is printed even when the report was asked without a second column (no comparison): the heading is the circular's.
    prevLabel:
      titles?.prev ??
      (second
        ? (columnLabels?.[second.key] ?? readableLabel(second.label))
        : ''),
    startText: asAt ? end : start,
    endText: end,
    // "Tại ngày" for a statement of a day (the balance sheet), "Từ ngày … đến ngày …" for one of a period.
    // A tree statement writes it in the language of the print; the Thông tư 99 forms stay Vietnamese (no `language`).
    text: asAt
      ? sheetWord(language ?? 'vi-VN', 'periodAsAt').replace('{date}', end)
      : sheetWord(language ?? 'vi-VN', 'periodRange')
          .replace('{from}', start)
          .replace('{to}', end),
  };
}

/** The data of B01, B02 or B03: one `ms_<code>` object per indicator with its two columns. */
export function tt99Data(
  result: TemplateResult,
  method: 'indirect' | 'direct',
  report: StatutoryReport,
  compareWith?: string,
): Record<string, unknown> {
  const columns = result.columns;
  const period = periodOf(
    columns,
    report.startsWith('b01'),
    tt99ColumnTitles(report, compareWith),
  );
  const data: Record<string, unknown> = {
    // An interim form names its quarter; its columns keep the names printed on it.
    period: result.interim
      ? {
          ...period,
          quarterText: ['I', 'II', 'III', 'IV'][result.interim.quarter - 1],
        }
      : period,
    currency: result.currency,
    currencyName: result.currency === 'VND' ? 'Đồng' : result.currency,
    method: {
      value: method,
      label: method === 'direct' ? 'Trực tiếp' : 'Gián tiếp',
    },
  };
  const [first, second, third, fourth] = columns;
  for (const row of result.rows) {
    if (!row.referenceCode.startsWith('ms_')) continue;
    const of = (column: typeof first | undefined) =>
      column ? (row.values[column.key] ?? null) : null;
    const cur = of(first);
    const prev = of(second);
    data[row.referenceCode] = {
      cur,
      prev,
      curText: statementText(cur),
      prevText: statementText(prev),
      // The year to date of an interim form with the quarter beside it.
      ...(third
        ? {
            ytd: of(third),
            ytdPrev: of(fourth),
            ytdText: statementText(of(third)),
            ytdPrevText: statementText(of(fourth)),
          }
        : {}),
    };
  }
  return data;
}

/** The data of a statement by the account tree: its rows, with the first columns of figures. */
export function treeData(
  result: StatementResult,
  labelOf: (row: StatementResult['rows'][number]) => string,
  /** The language of the print, and the names of the period columns the browser wrote in it (`columnLabel`, by column key). */
  options: {
    readonly language?: PrintLanguage;
    readonly columnLabels?: Readonly<Record<string, string>>;
  } = {},
): Record<string, unknown> {
  const columns = result.columns.slice(0, TREE_COLUMNS);
  const data: Record<string, unknown> = {
    period: periodOf(
      result.columns,
      result.report === 'balanceSheet',
      undefined,
      options.language,
      options.columnLabels,
    ),
    currency: result.currency,
    // The word "Đồng" is Vietnamese; a print in another language names the currency by its code.
    currencyName:
      result.currency === 'VND' && (options.language ?? 'vi-VN') === 'vi-VN'
        ? 'Đồng'
        : result.currency,
  };
  data.cols = Object.fromEntries(
    columns.map((column, at) => [
      `c${at + 1}`,
      options.columnLabels?.[column.key] ?? readableLabel(column.label),
    ]),
  );
  data.rows = result.rows.map((row) => {
    const label = labelOf(row);
    const out: Record<string, unknown> = {
      label,
      number: row.number ?? '',
      labelIndented: `${' '.repeat(Math.min(row.indent, 6) * 3)}${label}`,
      totalText: row.total === null ? '' : numberText(row.total, 2),
    };
    columns.forEach((column, at) => {
      const value = row.values[column.key];
      out[`v${at + 1}Text`] =
        value === null || value === undefined ? '' : numberText(value, 2);
    });
    return out;
  });
  return data;
}

/**
 * The data of F01-DNN (Circular 133, Phụ lục 2 mục III): the accounts of level 1 (three digits) of the trial balance with their six
 * figures, and the total. The `unbalanced` flags say which pair of columns (opening, period, closing) debit differs from credit.
 */
export function trialData(result: TrialBalanceResult): Record<string, unknown> {
  const figure = (value: number): string => (value ? numberText(value, 2) : '');
  const level1 = result.rows.filter((row) => /^\d{3}$/u.test(row.number ?? ''));
  const rows = level1.map((row) => ({
    number: row.number ?? '',
    name: row.name,
    openingDebitText: figure(row.openingDebit),
    openingCreditText: figure(row.openingCredit),
    debitText: figure(row.debit),
    creditText: figure(row.credit),
    closingDebitText: figure(row.closingDebit),
    closingCreditText: figure(row.closingCredit),
  }));
  // The total is the sum of the rows printed, not the total of the tree: the tree nets a contra account (214) into its root, the form does not.
  const sum = (
    field:
      | 'openingDebit'
      | 'openingCredit'
      | 'debit'
      | 'credit'
      | 'closingDebit'
      | 'closingCredit',
  ): number =>
    Math.round(level1.reduce((acc, row) => acc + row[field], 0) * 100) / 100;
  const total = {
    openingDebit: sum('openingDebit'),
    openingCredit: sum('openingCredit'),
    debit: sum('debit'),
    credit: sum('credit'),
    closingDebit: sum('closingDebit'),
    closingCredit: sum('closingCredit'),
  };
  const first = dateParts(result.from);
  return {
    period: {
      yearText: (dateParts(result.to)?.text ?? '').slice(-4),
      startText: first?.text ?? '',
      endText: dateParts(result.to)?.text ?? '',
    },
    rows,
    total: {
      openingDebitText: numberText(total.openingDebit, 2),
      openingCreditText: numberText(total.openingCredit, 2),
      debitText: numberText(total.debit, 2),
      creditText: numberText(total.credit, 2),
      closingDebitText: numberText(total.closingDebit, 2),
      closingCreditText: numberText(total.closingCredit, 2),
    },
    unbalanced: result.unbalanced,
  };
}

/**
 * The tags of a Thuyết minh (B09), after the layout of `scripts/print/build-templates.ts`: `{d.t<order>}` the text a person typed for a part,
 * `{d.r<order>.name}` and `{d.r<order>.c<i>Text}` a line of a table and its figures, and `{d.d<order>[i].name}` with
 * `{d.d<order>[i].c<i>Text}` the lines made for one account each (the order is the row's `order` in the form).
 */
export function noteTags(key: string): TagInfo[] {
  const form = NOTE_FORMS.find(
    (item) => `${noteFrameworkOf(item.key)}.${noteReportKey(item.key)}` === key,
  );
  if (!form) return [];
  const out: TagInfo[] = [];
  for (const row of form.rows) {
    if (row.type === 'part' || row.type === 'text' || row.type === 'tableLabel')
      out.push(tag(`t${row.order}`, 'Nội dung thuyết minh'));
    if (row.type !== 'tableRow' && row.type !== 'tableTotal') continue;
    const width =
      row.cols ||
      form.tables.find((t) => t.id === row.table)?.columns.length ||
      0;
    const own = NOTE_SOURCES[form.key]?.[row.order];
    // The lines made one for each account repeat as a list; the others are one object each.
    const base = own?.perAccount ? `d${row.order}[i]` : `r${row.order}`;
    out.push(tag(`${base}.name`, row.name ?? ''));
    for (let at = 0; at < width; at += 1)
      out.push(tag(`${base}.c${at}Text`, '1.250.000'));
  }
  return out;
}

/**
 * The data of a note to print: its parts and lines by `order` (the key `order/account` of a line made for an account goes to the list
 * `d<order>`), the figures as text the way the statements write them. The period is the fiscal year's.
 */
export function noteData(view: NoteView): Record<string, unknown> {
  const end = dateParts(view.note.end)?.text ?? '';
  const data: Record<string, unknown> = {
    period: {
      yearText: end.slice(-4),
      startText: dateParts(view.note.start)?.text ?? '',
      endText: end,
      text: `Năm ${end.slice(-4)}`,
    },
    currency: 'VND',
    currencyName: 'Đồng',
  };
  for (const [order, text] of Object.entries(view.texts))
    data[`t${order}`] = text;
  const figures = (cells: NoteView['rows'][number]['cells']) =>
    Object.fromEntries(
      cells.map((cell, at) => [
        `c${at}Text`,
        cell.text ?? (cell.value === null ? '' : statementText(cell.value)),
      ]),
    );
  for (const item of view.rows) {
    if (item.row.type !== 'tableRow' && item.row.type !== 'tableTotal')
      continue;
    const line = {
      // A line the person names stays empty until they do; the form's own wording would print as if it were a name.
      name: item.typedName
        ? (item.name ?? '')
        : (item.name ?? item.row.name ?? ''),
      ...figures(item.cells),
    };
    if (item.key.includes('/')) {
      const list = (data[`d${item.row.order}`] ??= []) as unknown[];
      list.push(line);
    } else data[`r${item.key}`] = line;
  }
  return data;
}
