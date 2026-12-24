import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../documents/registry.js';
import type { DocumentRecord, DocumentRefs } from '../documents/service.js';
import { PrintError } from './errors.js';
import { INVOICE_TYPES } from './invoice-print.js';
import { dateParts, dateTimeText, numberText, wordsText } from './format.js';
import type { PrintLanguage } from './language.js';
import { sheetWord } from './sheet-words.js';
import { buyingListTags } from './buying-list-print.js';
import { STOCK_PRINT_TYPES, stockTags } from './stock-print.js';

/**
 * The plain data a template is rendered with (`.agents/rules/print.md`, "Dữ liệu của mẫu"). Built from a record the
 * document service returned for the person, so a field of an information group they cannot see is simply not there,
 * and from nothing else: never an ORM model.
 *
 * - A string or text field is its value; `ref: user | unit` is `{ id, name }`; a catalog link is
 *   `{ id, code, name, label }` (an account's `code` is its number); a choice is `{ value, label }`.
 * - A date is written `29/11/2026` (`<name>Raw` keeps `2026-11-29`, `<name>Day`, `<name>Month` and `<name>Year` the
 *   parts, for "Ngày … tháng … năm …").
 * - A number is the number, with `<name>Text` as written in Vietnam; a decimal also has `<name>Words`, the amount in
 *   words. A boolean is `true` / `false` with `<name>Text` "Có" / "Không".
 * - A line table is an array under its key, each row with `no` (1, 2, …) and the same shapes.
 */

export const MAX_PRINT_LINES = 2000;

/** What the browser translated: `field` (or `<line>.<field>`) → option value → text, `status` for the document's state. */
export type PrintLabels = Readonly<
  Record<string, Readonly<Record<string, string>>>
>;

export interface PrintSource {
  readonly type: DocumentType;
  readonly record: DocumentRecord;
  readonly refs: DocumentRefs;
  readonly labels: PrintLabels;
  /** The language of the print: the amount in words and a yes or no are written in it (default Vietnamese). */
  readonly language?: PrintLanguage;
}

const text = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return String(value);
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
};

function shape(
  out: Record<string, unknown>,
  name: string,
  field: DocumentFieldDefinition,
  value: unknown,
  scope: string,
  source: PrintSource,
  currency: string,
): void {
  switch (field.type) {
    case 'string':
    case 'text': {
      if (field.ref === 'user' || field.ref === 'unit') {
        const id = text(value);
        const names =
          field.ref === 'user' ? source.refs.users : source.refs.units;
        out[name] = { id, name: id ? (names[id] ?? '') : '' };
      } else out[name] = text(value);
      return;
    }
    case 'integer':
    case 'decimal': {
      const number =
        value === null || value === undefined || value === ''
          ? null
          : Number(value);
      out[name] = number;
      const digits = field.digits?.[1] ?? 4;
      out[`${name}Text`] = numberText(
        number,
        field.type === 'integer' ? 0 : digits,
      );
      if (field.type === 'decimal')
        out[`${name}Words`] = wordsText(number, currency, source.language);
      return;
    }
    case 'boolean': {
      const flag = value === true || value === 1 || value === '1';
      out[name] = flag;
      out[`${name}Text`] = sheetWord(
        source.language ?? 'vi-VN',
        flag ? 'yes' : 'no',
      );
      return;
    }
    case 'date': {
      const parts = dateParts(value);
      out[name] = parts?.text ?? '';
      out[`${name}Raw`] = parts?.raw ?? '';
      out[`${name}Day`] = parts?.day ?? '';
      out[`${name}Month`] = parts?.month ?? '';
      out[`${name}Year`] = parts?.year ?? '';
      return;
    }
    case 'datetime': {
      out[name] = dateTimeText(value);
      return;
    }
    case 'catalog': {
      const id = text(value);
      const found = id
        ? source.refs.catalogs[field.catalog ?? '']?.[id]
        : undefined;
      const code = found?.number ?? found?.code ?? '';
      // A unit or warehouse whose code is its name is written once.
      const label = [...new Set([code, found?.name ?? ''])]
        .filter(Boolean)
        .join(' ');
      out[name] = {
        id,
        code: text(code),
        name: found?.name ?? '',
        label: found ? label : '',
      };
      return;
    }
    case 'choice': {
      const raw = text(value);
      const given = source.labels[scope]?.[raw];
      out[name] = { value: raw, label: given ?? raw };
      return;
    }
  }
}

function shapeFields(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Readonly<Record<string, unknown>>,
  prefix: string,
  source: PrintSource,
  currency: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(fields)) {
    // A field the person's groups hide is not in the record: it stays out of the data, so a tag naming it prints blank.
    if (!(name in row)) continue;
    shape(out, name, field, row[name], `${prefix}${name}`, source, currency);
  }
  return out;
}

/** The data of one document: its header, its lines and the standard columns. */
export function documentData(source: PrintSource): Record<string, unknown> {
  const { type, record } = source;
  const currency =
    text(record.currency) ||
    text(record.paidFromAccountCurrency) ||
    text(record.accountCurrency) ||
    'VND';
  const data = shapeFields(type.fields, record, '', source, currency);
  data.id = text(record.id);
  data.number = text(record.number);
  data.referenceNo = text(record.referenceNo);
  const status = text(record.status);
  const completed =
    status === 'completed' && type.completedBy
      ? source.labels.completed?.[text(record[type.completedBy.field])]
      : undefined;
  data.status = {
    value: status,
    label: completed ?? source.labels.status?.[status] ?? status,
  };
  const created = dateParts(record.createdAt);
  data.createdAt = created?.text ?? '';
  const owner = text(record.ownerId);
  data.owner = {
    id: owner,
    name: owner ? (source.refs.users[owner] ?? '') : '',
  };
  const unit = text(record.unitId);
  data.unit = { id: unit, name: unit ? (source.refs.units[unit] ?? '') : '' };
  data.typeTitle = source.labels.$type?.title ?? type.key;
  // The amount in words is written on the record when it is saved, in Vietnamese: in another language it is written again,
  // from whichever total it names, and left empty where the words of that language are not known (the form hides the line).
  const words = text(record.inWords);
  if (words && source.language && source.language !== 'vi-VN') {
    const total = [record.roundedTotal, record.grandTotal]
      .map((value) => Math.abs(Number(value)))
      .find(
        (value) =>
          Number.isFinite(value) &&
          wordsText(value, currency, 'vi-VN') === words,
      );
    if (total !== undefined)
      data.inWords = wordsText(total, currency, source.language);
  }
  const lines = (record.lines ?? {}) as Readonly<
    Record<string, readonly Record<string, unknown>[]>
  >;
  for (const line of type.lines) {
    const rows = lines[line.key] ?? [];
    if (rows.length > MAX_PRINT_LINES)
      throw new PrintError(
        'TOO_MANY_LINES',
        `${text(record.number)} has ${rows.length} lines; a print takes at most ${MAX_PRINT_LINES}.`,
        { max: MAX_PRINT_LINES, count: rows.length },
      );
    data[line.key] = rows.map((row, index) => ({
      no: index + 1,
      ...shapeFields(line.fields, row, `${line.key}.`, source, currency),
    }));
  }
  return data;
}

/** What the "Thẻ dữ liệu" screen lists of a type: every tag with an example, from the declaration alone. */
export interface TagInfo {
  /** The tag as written in the file, `{d.postingDate}`. */
  readonly tag: string;
  /** `text`, `number`, `date`, `catalog`, `choice`, `boolean`, `rows`. */
  readonly kind: string;
  /** The field's translation key (the browser names it) or a plain word for a standard tag. */
  readonly titleKey: string | null;
  readonly example: string;
  /** For a line table's tags: the key of the table. */
  readonly line?: string;
}

const EXAMPLE: Readonly<Record<string, string>> = {
  string: 'Công ty TNHH Ánh Dương',
  text: 'Thanh toán tiền hàng đợt 1',
  integer: '12',
  decimal: '1.250.000',
  boolean: 'Có',
  date: '29/11/2026',
  datetime: '29/11/2026 14:05',
  catalog: '111 Tiền mặt',
  choice: 'Đã duyệt',
};

function tagsOf(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  path: (name: string) => string,
  line?: string,
): TagInfo[] {
  const out: TagInfo[] = [];
  const add = (
    name: string,
    kind: string,
    titleKey: string | null,
    example: string,
  ) =>
    out.push({
      tag: `{d.${path(name)}}`,
      kind,
      titleKey,
      example,
      ...(line ? { line } : {}),
    });
  for (const [name, field] of Object.entries(fields)) {
    const title = field.title;
    switch (field.type) {
      case 'string':
      case 'text':
        if (field.ref) {
          add(`${name}.name`, 'text', title, 'Nguyễn Văn An');
        } else add(name, 'text', title, EXAMPLE[field.type]);
        break;
      case 'integer':
        add(name, 'number', title, '12');
        add(`${name}Text`, 'text', title, '12');
        break;
      case 'decimal':
        add(name, 'number', title, '1250000');
        add(`${name}Text`, 'text', title, '1.250.000');
        add(
          `${name}Words`,
          'text',
          title,
          'Một triệu hai trăm năm mươi nghìn đồng chẵn',
        );
        break;
      case 'boolean':
        add(name, 'boolean', title, 'true');
        add(`${name}Text`, 'text', title, 'Có');
        break;
      case 'date':
        add(name, 'date', title, '29/11/2026');
        add(`${name}Day`, 'text', title, '29');
        add(`${name}Month`, 'text', title, '11');
        add(`${name}Year`, 'text', title, '2026');
        break;
      case 'datetime':
        add(name, 'date', title, EXAMPLE.datetime);
        break;
      case 'catalog':
        add(`${name}.code`, 'catalog', title, '111');
        add(`${name}.name`, 'catalog', title, 'Tiền mặt');
        add(`${name}.label`, 'catalog', title, EXAMPLE.catalog);
        break;
      case 'choice':
        add(`${name}.label`, 'choice', title, EXAMPLE.choice);
        add(`${name}.value`, 'choice', title, 'approved');
        break;
    }
  }
  return out;
}

/** The tags of a document type: its header, then each line table (`{d.items[i].itemName}`), then the standard ones. */
export function documentTags(type: DocumentType): TagInfo[] {
  const header = tagsOf(type.fields, (name) => name);
  const standard: TagInfo[] = [
    {
      tag: '{d.number}',
      kind: 'text',
      titleKey: null,
      example: 'PT-2026-00012',
    },
    {
      tag: '{d.referenceNo}',
      kind: 'text',
      titleKey: null,
      example: 'HĐ-0345',
    },
    {
      tag: '{d.status.label}',
      kind: 'choice',
      titleKey: null,
      example: 'Đã duyệt',
    },
    {
      tag: '{d.createdAt}',
      kind: 'date',
      titleKey: null,
      example: '29/11/2026',
    },
    {
      tag: '{d.owner.name}',
      kind: 'text',
      titleKey: null,
      example: 'Nguyễn Văn An',
    },
    {
      tag: '{d.unit.name}',
      kind: 'text',
      titleKey: null,
      example: 'Phòng Kế toán',
    },
    {
      tag: '{d.typeTitle}',
      kind: 'text',
      titleKey: null,
      example: 'Phiếu thanh toán',
    },
  ];
  // An invoice's print also reads its letter head and its terms, and takes a title of its own (`invoice-print.ts`).
  const invoice: TagInfo[] = INVOICE_TYPES.has(type.key)
    ? [
        {
          tag: '{d.invoiceTitle}',
          kind: 'text',
          titleKey: null,
          example: 'HOÁ ĐƠN BÁN HÀNG',
        },
        {
          tag: '{d.termsText}',
          kind: 'text',
          titleKey: null,
          example: 'Thanh toán trong 30 ngày.',
        },
        {
          tag: '{d.letterHeadHeader}',
          kind: 'text',
          titleKey: null,
          example: 'Công ty TNHH Ánh Dương',
        },
        {
          tag: '{d.letterHeadFooter}',
          kind: 'text',
          titleKey: null,
          example: 'Cảm ơn quý khách',
        },
        {
          tag: '{d.letterHeadFooterImage}',
          kind: 'text',
          titleKey: null,
          example: '',
        },
      ]
    : [];
  const lines = type.lines.flatMap((line) => [
    {
      tag: `{d.${line.key}[i].no}`,
      kind: 'rows',
      titleKey: line.title,
      example: '1',
      line: line.key,
    },
    ...tagsOf(line.fields, (name) => `${line.key}[i].${name}`, line.key),
  ]);
  // A stock voucher's print reads the figures of its forms under `vt` (stock-print.ts).
  const stock: TagInfo[] =
    STOCK_PRINT_TYPES.has(type.key) || type.key === 'purchaseInvoice'
      ? [...stockTags(type.key)]
      : [];
  // A buying list's print reads `d.bl` (buying-list-print.ts).
  const sheet: TagInfo[] =
    type.key === 'purchaseInvoice' ? [...buyingListTags()] : [];
  // A repair of an asset prints the number of the card it is about, not the card's id (`d.assetNumber`).
  const card: TagInfo[] =
    type.key === 'assetRepair'
      ? [
          {
            tag: '{d.assetNumber}',
            kind: 'text',
            titleKey: 'accounting.asset.title',
            example: 'TS-2026-00001',
          },
        ]
      : [];
  return [
    ...standard,
    ...invoice,
    ...stock,
    ...sheet,
    ...card,
    ...header,
    ...lines,
  ];
}
