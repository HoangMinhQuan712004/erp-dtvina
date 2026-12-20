/**
 * Writes the standard print format of every accounting document type that has none yet (`server/print/templates/*.docx`,
 * `server/print/document-seeds.ts`). Run it again after changing a layout here and commit what it writes:
 *
 *   pnpm exec tsx scripts/print/build-document-templates.ts
 *
 * Frappe prints a document with its "Standard" print format (`frappe/printing/page/print_format_builder`, `get_print_format`):
 * the fields of the form in order, those with a value, no section or column breaks, a child table as a grid. The fields are
 * read here from the ERPNext JSON of the doctype (`/root/jobs/erpnext/erpnext`) in their order, skipping `hidden` and
 * `print_hide` ones and those erp2 does not keep, and named by the Vietnamese words of the client's locale. A field with no
 * value is hidden by Carbone (`hideBegin`/`hideEnd`). Dunning also has the "Dunning Letter" print format
 * (`accounts/print_format/dunning_letter`): the customer and address on the left, the notice type, number and date on the
 * right, the letter's text, the overdue payments, the four totals and the closing text.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  DocumentFieldDefinition,
  DocumentType,
} from '../../server/documents/registry.js';
import { createProcessPaymentReconciliationType } from '../../server/accounting/auto-reconcile.js';
import { createAssetMaintenanceLogType } from '../../server/accounting/maintenance-types.js';
import { createBankTransactionType } from '../../server/accounting/bank-transaction.js';
import { createBudgetType } from '../../server/accounting/budget-types.js';
import { createProcessDeferredType } from '../../server/accounting/deferred-types.js';
import { createCostCenterAllocationType } from '../../server/accounting/dimension-types.js';
import { createDunningType } from '../../server/accounting/dunning.js';
import {
  createAssetCapitalizationType,
  createAssetRepairType,
  createAssetValueAdjustmentType,
} from '../../server/accounting/asset-adjust-types.js';
import {
  createAssetMovementType,
  createAssetShiftAllocationType,
  createAssetType,
} from '../../server/accounting/asset-types.js';
import {
  createBankGuaranteeType,
  createExchangeRateRevaluationType,
} from '../../server/accounting/fx-types.js';
import { createPaymentRequestType } from '../../server/accounting/payment-request.js';
import { createPeriodClosingVoucherType } from '../../server/accounting/period-closing-type.js';
import { createProcessSubscriptionType } from '../../server/accounting/process-subscription.js';
import {
  createRepostAccountingLedgerType,
  createRepostPaymentLedgerType,
} from '../../server/accounting/repost.js';
import { createUnreconcilePaymentType } from '../../server/accounting/unreconcile.js';
import {
  PURCHASE_ORDER,
  purchasingDocumentTypes,
} from '../../server/purchasing/documents.js';
import {
  A4,
  docx,
  para,
  run,
  table,
  type Cell,
} from './office.js';
import { materialRequestType } from '../../server/purchasing/request-types.js';
import { pageHead } from './page-head.js';
import { lookup, sheet, translated, usedOutsideSheet, word, wordsOf } from './words.js';
import viVN from '../../client/locales/vi-VN.js';

const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../server/print',
);
const OUT = path.join(ROOT, 'templates');
const ERP = '/root/jobs/erpnext/erpnext';

const noop = (() => undefined) as never;
const noopStep = () => Promise.resolve();

interface Spec {
  readonly create: () => DocumentType;
  /** The folder of the ERPNext doctype under `erpnext/`. */
  readonly erp: string;
}

const SPECS: readonly Spec[] = [
  {
    create: () =>
      purchasingDocumentTypes(noopStep, undefined).find(
        (type) => type.key === PURCHASE_ORDER,
      )!,
    erp: 'buying/doctype/purchase_order',
  },
  {
    create: () => materialRequestType(noopStep),
    erp: 'stock/doctype/material_request',
  },
  { create: () => createDunningType(noop), erp: 'accounts/doctype/dunning' },
  { create: () => createPaymentRequestType(noop), erp: 'accounts/doctype/payment_request' },
  { create: () => createBankGuaranteeType(noop), erp: 'accounts/doctype/bank_guarantee' },
  { create: () => createExchangeRateRevaluationType(noop), erp: 'accounts/doctype/exchange_rate_revaluation' },
  { create: () => createPeriodClosingVoucherType(), erp: 'accounts/doctype/period_closing_voucher' },
  { create: () => createRepostAccountingLedgerType(noop), erp: 'accounts/doctype/repost_accounting_ledger' },
  { create: () => createRepostPaymentLedgerType(noop), erp: 'accounts/doctype/repost_payment_ledger' },
  { create: () => createProcessSubscriptionType(noop), erp: 'accounts/doctype/process_subscription' },
  { create: () => createProcessDeferredType(noop), erp: 'accounts/doctype/process_deferred_accounting' },
  { create: () => createProcessPaymentReconciliationType(noop), erp: 'accounts/doctype/process_payment_reconciliation' },
  { create: () => createUnreconcilePaymentType(noop), erp: 'accounts/doctype/unreconcile_payment' },
  { create: () => createBankTransactionType(noop), erp: 'accounts/doctype/bank_transaction' },
  { create: () => createBudgetType(noop), erp: 'accounts/doctype/budget' },
  { create: () => createCostCenterAllocationType(), erp: 'accounts/doctype/cost_center_allocation' },
  { create: () => createAssetType(noop, noop), erp: 'assets/doctype/asset' },
  { create: () => createAssetMovementType(noop), erp: 'assets/doctype/asset_movement' },
  { create: () => createAssetRepairType(noop), erp: 'assets/doctype/asset_repair' },
  { create: () => createAssetValueAdjustmentType(noop), erp: 'assets/doctype/asset_value_adjustment' },
  { create: () => createAssetCapitalizationType(noop), erp: 'assets/doctype/asset_capitalization' },
  { create: () => createAssetShiftAllocationType(noop), erp: 'assets/doctype/asset_shift_allocation' },
  { create: () => createAssetMaintenanceLogType(noop), erp: 'assets/doctype/asset_maintenance_log' },
];

// ------------------------------------------------------------------ words

/** Keys the locale files do not have, so the label is the ERPNext name in English and is not translated (reported when the script ends). */
const untranslated = new Set<string>();

/**
 * A key of the client's locale (`accounting.dunning.title`) as the label a template writes, or '' when the locale has none; the label
 * follows the language of the print (`words.ts`).
 */
function words(key: string | undefined): string {
  if (!key || !lookup(viVN, key)) return '';
  return word(key);
}

/** The Vietnamese text of a key, for the names of the seeds (`name`, `description`), which are not printed. */
function plain(key: string | undefined): string {
  return key ? lookup(viVN, key) : '';
}

const camel = (name: string): string =>
  name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

// ------------------------------------------------------------------ ERPNext

interface ErpField {
  fieldname?: string;
  fieldtype: string;
  label?: string;
  options?: string;
  hidden?: number;
  print_hide?: number;
  in_list_view?: number;
}

function erpFields(folder: string): ErpField[] {
  const name = path.basename(folder);
  const file = path.join(folder, `${name}.json`);
  const json = JSON.parse(readFileSync(file, 'utf8')) as { fields: ErpField[] };
  return json.fields;
}

/** The folder of a child doctype by its title ("Overdue Payment" → `overdue_payment`), searched under `accounts` and `assets`. */
function childFolder(title: string): string | undefined {
  const scrub = title.toLowerCase().replace(/[ -]/g, '_');
  for (const app of [
    'accounts/doctype',
    'assets/doctype',
    'stock/doctype',
    'setup/doctype',
    'buying/doctype',
  ]) {
    const folder = path.join(ERP, app, scrub);
    if (existsSync(path.join(folder, `${scrub}.json`))) return folder;
  }
  return undefined;
}

const SKIPPED = new Set([
  'Section Break',
  'Column Break',
  'Tab Break',
  'HTML',
  'Button',
  'Table',
  'Table MultiSelect',
  'Heading',
  'Fold',
  'Image',
  'Attach',
  'Attach Image',
  'Barcode',
  'Geolocation',
  'Signature',
]);
/** Fields of the framework, not of the form's content. */
const STANDARD = new Set([
  'amended_from',
  'naming_series',
  'company',
  'posting_date',
]);

// ------------------------------------------------------------------ tags

interface Shown {
  readonly label: string;
  /** The tag that holds the value. */
  readonly tag: (prefix: string) => string;
  /** The tag the "is empty" test reads. */
  readonly right: boolean;
}

/** A field with no title in the locale and no label in ERPNext, named by a `print.sheet` word. */
const NAMED: Readonly<Record<string, string>> = { qty: 'qty', plan: 'plan' };

function shownField(
  name: string,
  field: DocumentFieldDefinition,
  fallback: string,
): Shown {
  const named = NAMED[name];
  const label =
    words(field.title) ||
    (named
      ? sheet(named)
      : (untranslated.add(`${name}: ${fallback}`), fallback || name));
  switch (field.type) {
    case 'integer':
    case 'decimal':
      return { label, tag: (p) => `${p}${name}Text`, right: true };
    case 'boolean':
      return { label, tag: (p) => `${p}${name}Text`, right: false };
    case 'catalog':
      return { label, tag: (p) => `${p}${name}.label`, right: false };
    case 'choice':
      return { label, tag: (p) => `${p}${name}.label`, right: false };
    default:
      return field.ref
        ? { label, tag: (p) => `${p}${name}.name`, right: false }
        : { label, tag: (p) => `${p}${name}`, right: false };
  }
}

/** An ERPNext field erp2 keeps under another name. */
const ALIAS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  asset: { status: 'assetStatus' },
};

/** Fields of erp2 that the ERPNext form lacks and the print still shows (TS0: the equipment card and its repair). */
const EXTRA_FIELDS: Readonly<Record<string, readonly string[]>> = {
  asset: ['serialNumber', 'manufacturer'],
  assetRepair: ['repairedBy'],
};

/** A child table that prints nothing when it has no row, heading included (the equipment forms with Kế toán off have none). */
const HIDE_EMPTY_TABLE = new Set(['asset', 'assetRepair']);

const FONT_SIZE = 22;

const headWords = () => ({
  taxId: sheet('taxId'),
  address: sheet('address'),
  phone: sheet('phone'),
  email: sheet('email'),
  website: sheet('website'),
});

/** A field's line: shown only when it has a value. */
const fieldLine = (label: string, tag: string): string =>
  para(
    [
      run(`{d.${tag}:ifEM():hideBegin}`),
      run(`${label}: `, { b: true }),
      run(`{d.${tag}}`),
      run(`{d.${tag}:hideEnd}`),
    ],
    { after: 40 },
  );

interface Built {
  readonly body: string[];
  readonly skipped: string[];
}

function standardBody(type: DocumentType, erp: string): Built {
  const width = A4.width - A4.left - A4.right;
  const title = words(type.title) || type.key.toUpperCase();
  const skipped: string[] = [];
  const body: string[] = [
    ...pageHead(width, headWords()),
    para(title, { align: 'center', before: 200, run: { b: true, size: 30, caps: true } }),
    para(
      [
        run(`${sheet('number')}: `),
        run('{d.number}', { b: true }),
        run(`    ${sheet('status')}: `),
        run('{d.status.label}'),
      ],
      { align: 'center', after: 160 },
    ),
  ];
  const fields = erpFields(path.join(ERP, erp));
  let shown = 0;
  for (const raw of fields) {
    if (!raw.fieldname || SKIPPED.has(raw.fieldtype)) continue;
    if (raw.hidden || raw.print_hide || STANDARD.has(raw.fieldname)) continue;
    const own = ALIAS[type.key]?.[raw.fieldname] ?? camel(raw.fieldname);
    const field = type.fields[own];
    if (!field) {
      skipped.push(raw.fieldname);
      continue;
    }
    const item = shownField(own, field, raw.label ?? '');
    // A repair names its card by the card's number, not by the id the record keeps (`d.assetNumber`, print/service.ts).
    body.push(
      fieldLine(
        item.label,
        type.key === 'assetRepair' && own === 'asset'
          ? 'assetNumber'
          : item.tag(''),
      ),
    );
    shown += 1;
  }
  // The fields erp2 added to the equipment forms (TS0), which ERPNext's own form does not have.
  for (const own of EXTRA_FIELDS[type.key] ?? []) {
    const field = type.fields[own];
    if (!field || fields.some((f) => f.fieldname && camel(f.fieldname) === own))
      continue;
    const item = shownField(own, field, '');
    body.push(fieldLine(item.label, item.tag('')));
  }
  // The posting date of the document is a field of its own in the forms that have one.
  if (type.fields.postingDate && !body.some((x) => x.includes('{d.postingDate'))) {
    body.splice(
      4,
      0,
      fieldLine(words(type.fields.postingDate.title) || sheet('postingDate'), 'postingDate'),
    );
  }
  for (const line of type.lines) {
    const erpTable = fields.find(
      (f) => f.fieldtype === 'Table' && f.fieldname && camel(f.fieldname) === line.key,
    );
    const folder = erpTable?.options ? childFolder(erpTable.options) : undefined;
    const child = folder ? erpFields(folder) : [];
    const columns = (
      child.some((f) => f.in_list_view)
        ? child.filter((f) => f.in_list_view)
        : child
    )
      .filter(
        (f) =>
          f.fieldname &&
          !SKIPPED.has(f.fieldtype) &&
          !f.hidden &&
          !f.print_hide &&
          line.fields[camel(f.fieldname)],
      )
      .slice(0, 7);
    if (!columns.length) {
      skipped.push(`${line.key} (no columns)`);
      continue;
    }
    const heading = words(line.title) || line.key;
    const hidden = HIDE_EMPTY_TABLE.has(type.key);
    if (hidden) body.push(para(`{d.${line.key}:ifEM():hideBegin}`));
    body.push(para(heading, { before: 200, after: 80, run: { b: true } }));
    const names = columns.map((f) => camel(f.fieldname as string));
    const noWidth = 700;
    const each = Math.floor((width - noWidth) / names.length);
    const widths = [noWidth, ...names.map(() => each)];
    const head: Cell[] = [
      { content: sheet('stt'), align: 'center', b: true, shade: 'F2F2F2', size: 20 },
      ...names.map((n, index) => ({
        content:
          words(line.fields[n]!.title) ||
          columns[index]!.label ||
          n,
        align: 'center' as const,
        b: true,
        shade: 'F2F2F2',
        size: 20,
      })),
    ];
    const cellOf = (n: string, at: string): Cell => {
      const item = shownField(n, line.fields[n]!, '');
      return {
        content: `{d.${line.key}[${at}].${item.tag('').replace(/^/, '')}}`,
        align: item.right ? 'right' : 'left',
        size: 20,
      };
    };
    body.push(
      table({
        widths,
        grid: true,
        header: true,
        rows: [
          head,
          [
            { content: `{d.${line.key}[i].no}`, align: 'center', size: 20 },
            ...names.map((n) => cellOf(n, 'i')),
          ],
          [
            { content: `{d.${line.key}[i+1].no}`, align: 'center', size: 20 },
            ...names.map(() => ({ content: '' })),
          ],
        ],
      }),
    );
    if (hidden) body.push(para(`{d.${line.key}:hideEnd}`));
  }
  void shown;
  return { body, skipped };
}

/** The "Dunning Letter" print format (`accounts/print_format/dunning_letter`). */
function dunningLetter(): string[] {
  const width = A4.width - A4.left - A4.right;
  const half = Math.floor(width / 2);
  const totals = ['totalOutstanding', 'dunningFee', 'totalInterest', 'grandTotal'];
  const names: Record<string, string> = {
    totalOutstanding: sheet('totalOutstanding'),
    dunningFee: sheet('dunningFee'),
    totalInterest: sheet('totalInterest'),
    grandTotal: sheet('dunningGrandTotal'),
  };
  const lineWidths = [700, 1800, 1700, 1500, 1400, 1200, width - 700 - 1800 - 1700 - 1500 - 1400 - 1200];
  const head = [
    sheet('stt'),
    sheet('invoice'),
    sheet('dueDate'),
    sheet('outstanding'),
    sheet('interest'),
    sheet('overdueDays'),
    sheet('description'),
  ].map(
    (text): Cell => ({ content: text, align: 'center', b: true, shade: 'F2F2F2', size: 20 }),
  );
  return [
    ...pageHead(width, headWords()),
    table({
      widths: [half, width - half],
      rows: [
        [
          {
            content: [
              para([run('{d.customerName}', { b: true })]),
              para('{d.addressDisplay}'),
            ],
            vAlign: 'top',
          },
          {
            content: [
              para([run('{d.dunningType.name}', { b: true, size: 34, caps: true })]),
              para([run('{d.number}', { size: 28 })]),
              para([run(`${sheet('date')}: `), run('{d.postingDate}')]),
            ],
            vAlign: 'top',
          },
        ],
      ],
    }),
    para('{d.bodyText}', { before: 240, after: 160 }),
    table({
      widths: lineWidths,
      grid: true,
      header: true,
      rows: [
        head,
        [
          { content: '{d.overduePayments[i].no}', align: 'center', size: 20 },
          { content: '{d.overduePayments[i].salesInvoice}', size: 20 },
          { content: '{d.overduePayments[i].dueDate}', align: 'center', size: 20 },
          { content: '{d.overduePayments[i].outstandingText}', align: 'right', size: 20 },
          { content: '{d.overduePayments[i].interestText}', align: 'right', size: 20 },
          { content: '{d.overduePayments[i].overdueDaysText}', align: 'right', size: 20 },
          { content: '{d.overduePayments[i].description}', size: 20 },
        ],
        [
          { content: '{d.overduePayments[i+1].no}', align: 'center', size: 20 },
          ...[1, 2, 3, 4, 5, 6].map(() => ({ content: '' })),
        ],
      ],
    }),
    para('', { after: 80 }),
    table({
      widths: [width - 2800, 2800],
      rows: totals.map((name): Cell[] => [
        { content: names[name]!, align: 'right', b: name === 'grandTotal' },
        { content: `{d.${name}Text}`, align: 'right', b: name === 'grandTotal' },
      ]),
    }),
    para('{d.closingText}', { before: 240 }),
  ];
}

// ------------------------------------------------------------------ main

interface Seed {
  readonly seedKey: string;
  readonly targetKey: string;
  readonly name: string;
  readonly description: string;
  readonly file: string;
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const files: Record<string, Buffer> = {};
  const seeds: Seed[] = [];
  const report: string[] = [];
  for (const spec of SPECS) {
    const type = spec.create();
    const title = plain(type.title) || type.key;
    const built = await translated(async () => standardBody(type, spec.erp));
    const file = `${type.key}-chuan.docx`;
    files[file] = await docx([...built.body], A4, FONT_SIZE);
    seeds.push({
      seedKey: `${type.key}.standard`,
      targetKey: type.key,
      name: `${title} (mẫu in chuẩn)`,
      description: `Bản in chuẩn của ${title}: các ô của màn hình theo thứ tự, ô nào có giá trị mới in, bảng dòng kẻ lưới.`,
      file,
    });
    report.push(`${type.key}: ${built.skipped.length ? `không có ở erp2: ${built.skipped.join(', ')}` : 'đủ'}`);
    if (type.key === 'dunning') {
      const letter = 'dunning-thu-nhac-no.docx';
      files[letter] = await docx(await translated(async () => dunningLetter()), A4, FONT_SIZE);
      seeds.push({
        seedKey: 'dunning.letter',
        targetKey: 'dunning',
        name: 'Thư nhắc nợ',
        description:
          'Mẫu in thư nhắc nợ: khách và địa chỉ, loại nhắc nợ, số và ngày, nội dung thư, các khoản quá hạn, bốn tổng và lời kết.',
        file: letter,
      });
    }
  }
  for (const [name, content] of Object.entries(files))
    await writeFile(path.join(OUT, name), content);
  const lines = Object.entries(files).map(
    ([name, content]) => `  '${name}': '${content.toString('base64')}',`,
  );
  const seedText = seeds
    .map(
      (seed) => `  {
    seedKey: ${JSON.stringify(seed.seedKey)},
    targetKind: 'document',
    targetKey: ${JSON.stringify(seed.targetKey)},
    name: ${JSON.stringify(seed.name)},
    description: ${JSON.stringify(seed.description)},
    file: ${JSON.stringify(seed.file)},
    format: 'docx',
  },`,
    )
    .join('\n');
  await writeFile(
    path.join(ROOT, 'document-seeds.ts'),
    [
      '// Generated by scripts/print/build-document-templates.ts; do not edit.',
      "import type { SeedTemplate } from './seeds.js';",
      '',
      '/** The standard print format of each accounting document type, and the Dunning Letter. */',
      'export const DOCUMENT_SEEDS: readonly SeedTemplate[] = [',
      seedText,
      '];',
      '',
      '/** Their files as base64, so a build carries them. */',
      'export const SHIPPED_DOCUMENT_TEMPLATES: Readonly<Record<string, string>> = {',
      ...lines,
      '};',
      '',
    ].join('\n'),
  );
  // The field titles the templates name, in the three languages, for the engine's `{t(key)}` markers (`server/print/sheet-words.ts`).
  const used = wordsOf(usedOutsideSheet());
  await writeFile(
    path.join(ROOT, 'document-words.ts'),
    [
      '// Generated by scripts/print/build-document-templates.ts; do not edit.',
      "import type { PrintLanguage } from './language.js';",
      '',
      '/** The titles of the fields the standard print formats name, by language (the keys of the client locale files). */',
      'export const DOCUMENT_WORDS: Readonly<Record<PrintLanguage, Readonly<Record<string, string>>>> = ' +
        JSON.stringify(used, null, 2) +
        ';',
      '',
    ].join('\n'),
  );
  if (untranslated.size) console.log(`Not translated (no locale key): ${[...untranslated].join('; ')}`);
  console.log(report.join('\n'));
  console.log(`${seeds.length} templates`);
  void readdirSync;
}

await main();
