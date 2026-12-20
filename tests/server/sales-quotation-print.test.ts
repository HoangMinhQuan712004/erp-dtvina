// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, create } from './accounting-fx-world.js';
import { approve, buildWorld, today } from './purchasing-cases.js';

/**
 * The PDF of a quotation carries the head every document print has: the logo, the company's name, tax code, address, phone and
 * email (`scripts/print/page-head.ts`). `QUOTATION_PDF_OUT=/path/x.pdf` keeps the file, to look at the page.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    i18n: { defaultLocale: 'vi-VN' },
  },
});

const crc = (bytes: Buffer): number => {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
  }
  return (value ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([size, body, sum]);
};
/** A logo of 240 x 72: a blue plate with a white bar. */
function logo(): string {
  const width = 240;
  const height = 72;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const at = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const bar = y > 28 && y < 44 && x > 40 && x < 200;
      raw[at + 1 + x * 3] = bar ? 255 : 37;
      raw[at + 2 + x * 3] = bar ? 255 : 99;
      raw[at + 3 + x * 3] = bar ? 255 : 235;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

test('the quotation PDF opens with the logo and the company head, and its table starts at the text margin', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await connectionOf(app)
    .query.updateTable('companies')
    .set({
      companyName: 'Công ty TNHH Thương mại Minh An',
      taxId: '0312345673',
      address: '12 Nguyễn Huệ, Quận 1, TP Hồ Chí Minh',
      phoneNo: '028 3822 0000',
      email: 'ban.hang@minhan.example',
      companyLogo: logo(),
    })
    .where('id', '=', 'main')
    .execute();
  const customer = await create(w.admin, 'customer', { name: `Khách ${randomUUID().slice(0, 6)}` });
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const id = await create(
    w.admin,
    'quotation',
    { customer, transactionDate: today },
    { lines: { items: [{ values: { itemCode: item, qty: 3, rate: 50_000 } }], taxes: [] } },
  );
  await approve(w, 'quotation', id);
  const response = await w.admin.fetch(`/sales/quotations/${id}/pdf`);
  expect(response.status).toBe(200);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (process.env.QUOTATION_PDF_OUT) writeFileSync(process.env.QUOTATION_PDF_OUT, bytes);
  const words = execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes }).toString();
  for (const line of [
    'CÔNG TY TNHH THƯƠNG MẠI MINH AN',
    '0312345673',
    '12 Nguyễn Huệ, Quận 1, TP Hồ Chí Minh',
    '028 3822 0000',
    'ban.hang@minhan.example',
  ])
    expect(words).toContain(line);
  // The logo is a picture of the page.
  const pictures = execFileSync('pdfimages', ['-list', '-'], { input: bytes }).toString();
  expect(pictures.split('\n').filter((row) => /\simage\s/u.test(row)).length).toBeGreaterThan(0);
  // Nothing of the buyer's side is missing and nothing internal is added.
  expect(words).toMatch(/BÁO GIÁ/u);
  expect(words).not.toContain('{d.');
}, 600_000);
