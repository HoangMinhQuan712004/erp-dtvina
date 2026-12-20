/**
 * Writes the print format of the quotation (`server/print/templates/quotation-chuan.docx`, `server/print/quotation-template.ts`).
 * Run it again after changing the layout here and commit what it writes:
 *
 *   pnpm exec tsx scripts/print/build-quotation-template.ts
 *
 * The letter a customer gets (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 10): the company's head, the customer and the
 * contact, the number and the dates, the lines, the totals and the terms. Same layout as the request for quotation, with prices.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { A4, docx, para, run, table, tab, type Cell } from './office.js';
import { pageHead } from './page-head.js';
import { sheet, translated } from './words.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = 'quotation-chuan.docx';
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
  const widths = [600, 3400, 1100, 1100, 1500, 1700];
  // The grid lines up with the text: it starts 70 right (the cell margin) and ends at the right margin.
  const scale = (width - 70) / widths.reduce((a, b) => a + b, 0);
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
  /** A figure row of the totals: the label at the left, the figure at the right margin. */
  const total = (label: string, tag: string, bold = false, only?: string) => {
    const row = para(
      [
        run(label, { b: bold }),
        tab(),
        run(`{d.${tag}}`, { b: bold }),
        ...(tag === 'grandTotalText' ? [run(' {d.currency}', { b: bold })] : []),
      ],
      { tabs: [{ pos: width, val: 'right' }], after: 40 },
    );
    return only
      ? [marker(`{d.${only}:ifGT(0):showBegin}`), row, marker(`{d.${only}:showEnd}`)]
      : [row];
  };
  return [
    ...pageHead(width, {
      taxId: sheet('taxId'),
      address: sheet('address'),
      phone: sheet('phone'),
      email: sheet('email'),
      website: sheet('website'),
    }),
    para([run(sheet('quotationTitle'), { b: true, size: 32 })], {
      align: 'center',
    }),
    para(
      [
        run(`${sheet('number')}: {d.number}    `),
        run(`${sheet('date')}: {d.transactionDate}`),
      ],
      { align: 'center', after: 160 },
    ),
    marker('{d.customerName:ifEM():hideBegin}'),
    para(
      [run(`${sheet('rfqTo')}: `), run('{d.customerName}', { b: true })],
      { after: 40 },
    ),
    marker('{d.customerName:hideEnd}'),
    ...line(sheet('rfqContact'), 'contactPerson'),
    ...line(sheet('address'), 'customerAddress'),
    ...line(sheet('quotationValidTill'), 'validTill'),
    para('', { after: 80 }),
    table({
      grid: true,
      header: true,
      indent: 70,
      widths: columns,
      rows: [
        [
          head(sheet('stt')),
          head(sheet('itemName')),
          head(sheet('qty')),
          head(sheet('uom')),
          head(sheet('rate')),
          head(sheet('amount')),
        ],
        [
          cell('{d.items[i].no}', 'center'),
          cell('{d.items[i].itemName}'),
          cell('{d.items[i].qtyText}', 'right'),
          cell('{d.items[i].uom.name}', 'center'),
          cell('{d.items[i].rateText}', 'right'),
          cell('{d.items[i].amountText}', 'right'),
        ],
        [
          cell('{d.items[i+1].no}'),
          cell(''),
          cell(''),
          cell(''),
          cell(''),
          cell(''),
        ],
      ],
    }),
    para('', { after: 80 }),
    ...total(sheet('netTotal'), 'totalText'),
    ...total(sheet('taxes'), 'totalTaxesAndChargesText', false, 'totalTaxesAndCharges'),
    ...total(sheet('discount'), 'discountAmountText', false, 'discountAmount'),
    ...total(sheet('grandTotal'), 'grandTotalText', true),
    ...block('inWords', sheet('inWords')),
    ...block('terms', sheet('terms')),
    para('', { after: 240 }),
    table({
      widths: [Math.round(width / 2), width - Math.round(width / 2)],
      rows: [
        [
          { content: '' },
          { content: sheet('quotationSigner'), align: 'center', b: true },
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
  path.join(HERE, '../../server/print/quotation-template.ts'),
  `/** Written by \`scripts/print/build-quotation-template.ts\`; do not edit. */

import type { SeedTemplate } from './seeds.js';

export const QUOTATION_SEEDS: readonly SeedTemplate[] = [
  {
    seedKey: 'quotation.standard',
    targetKind: 'document',
    targetKey: 'quotation',
    name: 'Báo giá',
    description: 'Thư báo giá gửi khách: tiêu đề công ty, khách và người liên hệ, số và ngày, hạn hiệu lực, bảng hàng, tổng tiền và điều khoản.',
    file: '${FILE}',
    format: 'docx',
  },
];

export const SHIPPED_QUOTATION_TEMPLATES: Readonly<Record<string, string>> = {
  '${FILE}':
    '${bytes.toString('base64')}',
};
`,
);
console.log(`wrote ${FILE}, ${bytes.length} bytes`);
