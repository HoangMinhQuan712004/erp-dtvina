/**
 * Writes the print format of the request for quotation (`server/print/templates/requestForQuotation-chuan.docx`,
 * `server/print/rfq-template.ts`). Run it again after changing the layout here and commit what it writes:
 *
 *   pnpm exec tsx scripts/print/build-rfq-template.ts
 *
 * One file goes to one supplier: it names that supplier alone, never the others asked. The price columns are left blank
 * for the supplier to write in.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { A4, docx, para, run, table, type Cell } from './office.js';
import { pageHead } from './page-head.js';
import { sheet, translated } from './words.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = 'requestForQuotation-chuan.docx';
const SIZE = 24;

const marker = (tag: string): string =>
  `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${run(tag, { size: 2 })}</w:p>`;

/** "Label: value", left out when the value is empty. */
const line = (label: string, tag: string): string[] => [
  marker(`{d.${tag}:ifEM():hideBegin}`),
  para([run(`${label}: `), run(`{d.${tag}}`)], { after: 40 }),
  marker(`{d.${tag}:hideEnd}`),
];

/** A text of its own, left out when empty. */
const block = (tag: string, label?: string): string[] => [
  marker(`{d.${tag}:ifEM():hideBegin}`),
  ...(label ? [para([run(label, { b: true })], { before: 120 })] : []),
  para([run(`{d.${tag}}`)], { before: label ? 0 : 120 }),
  marker(`{d.${tag}:hideEnd}`),
];

function body(): string[] {
  const width = A4.width - A4.left - A4.right;
  const widths = [600, 2300, 2038, 1100, 800, 1300, 1500];
  const scale = width / widths.reduce((a, b) => a + b, 0);
  const columns = widths.map((value) => Math.round(value * scale));
  const head = (text: string): Cell => ({
    content: text,
    align: 'center',
    b: true,
    shade: 'F2F2F2',
    size: 20,
  });
  const cell = (text: string, align: 'left' | 'center' | 'right' = 'left') => ({
    content: text,
    align,
    size: 20,
  });
  return [
    ...pageHead(width, {
      taxId: sheet('taxId'),
      address: sheet('address'),
      phone: sheet('phone'),
      email: sheet('email'),
      website: sheet('website'),
    }),
    para([run(sheet('rfqTitle'), { b: true, size: 32 })], { align: 'center' }),
    para(
      [
        run(`${sheet('number')}: {d.number}    `),
        run(`${sheet('date')}: {d.transactionDate}`),
      ],
      { align: 'center', after: 160 },
    ),
    marker('{d.vendor.name:ifEM():hideBegin}'),
    para([run(`${sheet('rfqTo')}: `), run('{d.vendor.name}', { b: true })], {
      after: 40,
    }),
    marker('{d.vendor.name:hideEnd}'),
    ...line(sheet('rfqContact'), 'vendor.contactPerson'),
    ...line(sheet('address'), 'vendor.address'),
    ...line(sheet('phone'), 'vendor.phone'),
    ...line(sheet('email'), 'vendor.email'),
    para([run('{d.subject}', { b: true })], { before: 120 }),
    ...block('messageToSupplier'),
    ...line(sheet('rfqNeededBy'), 'scheduleDate'),
    ...line(sheet('rfqDeliverTo'), 'deliveryWarehouse.name'),
    para('', { after: 80 }),
    table({
      grid: true,
      header: true,
      widths: columns,
      rows: [
        [
          head(sheet('stt')),
          head(sheet('itemName')),
          head(sheet('description')),
          head(sheet('qty')),
          head(sheet('uom')),
          head(sheet('rate')),
          head(sheet('amount')),
        ],
        [
          cell('{d.items[i].no}', 'center'),
          cell('{d.items[i].itemName}'),
          cell('{d.items[i].description}'),
          cell('{d.items[i].qtyText}', 'right'),
          cell('{d.items[i].uom.name}', 'center'),
          cell(''),
          cell(''),
        ],
        [
          cell('{d.items[i+1].no}'),
          cell(''),
          cell(''),
          cell(''),
          cell(''),
          cell(''),
          cell(''),
        ],
      ],
    }),
    ...block('terms', sheet('terms')),
    para('', { after: 240 }),
    table({
      widths: [Math.round(width / 2), width - Math.round(width / 2)],
      rows: [
        [
          { content: '' },
          { content: sheet('rfqSigner'), align: 'center', b: true },
        ],
        [
          { content: '' },
          { content: sheet('signHint'), align: 'center', i: true },
        ],
      ],
    }),
  ];
}

const bytes = await docx(await translated(async () => body()), A4, SIZE);
const templates = path.join(HERE, '../../server/print/templates');
await mkdir(templates, { recursive: true });
await writeFile(path.join(templates, FILE), bytes);
await writeFile(
  path.join(HERE, '../../server/print/rfq-template.ts'),
  `/** Written by \`scripts/print/build-rfq-template.ts\`; do not edit. */

import type { SeedTemplate } from './seeds.js';

export const RFQ_SEEDS: readonly SeedTemplate[] = [
  {
    seedKey: 'requestForQuotation.standard',
    targetKind: 'document',
    targetKey: 'requestForQuotation',
    name: 'Đề nghị báo giá',
    description: 'Thư đề nghị báo giá gửi từng nhà cung cấp.',
    file: '${FILE}',
    format: 'docx',
  },
];

export const SHIPPED_RFQ_TEMPLATES: Readonly<Record<string, string>> = {
  '${FILE}':
    '${bytes.toString('base64')}',
};
`,
);
console.log(`wrote ${FILE}, ${bytes.length} bytes`);
