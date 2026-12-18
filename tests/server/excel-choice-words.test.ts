// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { editColumns } from '../../server/excel/layout.js';
import { parseCell, toCell } from '../../server/excel/values.js';
import type { DocumentType } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, send } from './accounting-fx-world.js';
import { buildWorld, newItem } from './purchasing-cases.js';
import { makeRequest } from './purchasing-requests-cases.js';

/** A choice cell says the choice in the language of the person exporting, never its code (import-export.md). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('an editable file writes a choice in words and takes the words or the code back', () => {
  const type = {
    key: 'x',
    kind: 'catalog',
    lines: [],
    fields: {
      purpose: {
        type: 'choice',
        title: 't',
        options: [
          { value: 'purchase', title: 'a' },
          { value: 'issue', title: 'b' },
        ],
      },
    },
  } as unknown as DocumentType;
  const column = editColumns(
    type,
    ['purpose'],
    [],
    { 'purpose=purchase': 'Mua hàng', 'purpose=issue': 'Xuất dùng' },
    {
      manualNumber: false,
      keyTitle: 'Mã',
      numberTitle: 'Số',
      unitTitle: 'Đơn vị',
    },
  ).find((item) => item.field === 'purpose')!;
  const words = { yes: 'Có', no: 'Không', status: (status: string) => status };
  expect(toCell(column, 'issue', words, (_, id) => id)).toBe('Xuất dùng');
  expect(parseCell(column, 'xuất dùng')).toEqual({ value: 'issue' });
  expect(parseCell(column, 'purchase')).toEqual({ value: 'purchase' });
});

test('a list export writes the purpose of a material request in words', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  await makeRequest(w, [{ itemCode: item, qty: 2 }]);
  const started = await call(w.admin, '/excel/types/materialRequest/exports', {
    ...send({
      mode: 'all',
      columns: [{ field: 'purpose', title: 'Mục đích' }],
      titles: { 'purpose=purchase': 'Mua hàng' },
      locale: 'vi-VN',
    }),
  });
  expect(started.status).toBe(202);
  const id = (started.body.data as unknown as { id: string }).id;
  await expect
    .poll(
      async () =>
        (
          (await call(w.admin, `/excel/tasks/${id}`)).body.data as unknown as {
            status: string;
          }
        ).status,
      { timeout: 60_000 },
    )
    .toBe('completed');
  const file = await w.admin.fetch(`/excel/tasks/${id}/file`);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer,
  );
  expect(workbook.worksheets[0]!.getRow(2).getCell(1).value).toBe('Mua hàng');
}, 600_000);
