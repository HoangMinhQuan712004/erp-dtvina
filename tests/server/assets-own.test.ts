// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send, step, type Row } from './accounting-fx-world.js';

/**
 * TS0 (docs/design/tai-san-khong-ke-toan.md): with Kế toán off, Tài sản still keeps the equipment card, its movement, its
 * maintenance and its repair, with no value and no account; the two equipment reports answer; the accounting-only paths stay shut.
 */
const appOf = (regime: 'TT99' | 'TT133') =>
  createAppTest({
    createServer: createStandaloneServer,
    config: {
      app: { publicOrigin: 'http://localhost' },
      auth: { secret: 'test-auth-secret-at-least-32-characters' },
      features: { disabled: ['accounting'], accountingRegime: regime },
    },
  });

const mark = randomUUID().slice(0, 6);
const ACCOUNT_WORDS =
  /account|cost cent|tài khoản|trung tâm chi phí|journal|bút toán/iu;
const PICTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

for (const regime of ['TT133', 'TT99'] as const) {
  const test = appOf(regime);
  test(`${regime}: the equipment card, its movement, its repair and its reports work with Kế toán off`, async ({
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);

    // No category on the item: it carries the accounts, so it goes with the books (features/manifest.ts).
    const uom = await create(admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(admin, 'itemGroup', { name: `TB ${mark}` });
    const item = await create(admin, 'item', {
      name: `Máy cắt ${mark}`,
      uom,
      itemGroup: group,
      itemType: 'service',
      isFixedAsset: true,
    });
    const hall = await create(admin, 'location', { name: `Xưởng ${mark}` });
    const yard = await create(admin, 'location', { name: `Sân ${mark}` });

    // Someone keeps the card: its overview and its history read the names of people.
    const session = await admin.fetch('/auth/get-session');
    const { id: adminId, name: adminName } = (
      (await session.json()) as { user: { id: string; name: string } }
    ).user;

    const made = await call(
      admin,
      '/documents/asset/records',
      send({
        values: {
          itemCode: item,
          assetName: `Máy cắt ${mark}`,
          location: hall,
          purchaseDate: '2026-01-05',
          availableForUseDate: '2026-01-10',
          serialNumber: `SN-${mark}`,
          custodian: adminId,
          manufacturer: 'Hãng A',
          image: PICTURE,
        },
      }),
    );
    expect([made.status, made.body.error]).toEqual([201, undefined]);
    const id = made.body.data!.id;
    expect(made.body.data).toMatchObject({ serialNumber: `SN-${mark}` });
    expect(made.body.data).not.toHaveProperty('netPurchaseAmount');
    expect(JSON.stringify(made.body.data)).not.toMatch(
      /depreciation|costCenter/u,
    );

    // A write that names the value or the depreciation is refused as a hidden field.
    const refused = await call(
      admin,
      `/documents/asset/records/${id}`,
      send({ values: { netPurchaseAmount: 1000 } }, 'PATCH'),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      400,
      'FIELD_NOT_ALLOWED',
    ]);

    // A picture that is not an image is refused.
    const bad = await call(
      admin,
      '/documents/asset/records',
      send({
        values: {
          itemCode: item,
          assetName: 'Ảnh hỏng',
          location: hall,
          purchaseDate: '2026-01-05',
          availableForUseDate: '2026-01-10',
          image: 'data:text/html;base64,AAAA',
        },
      }),
    );
    expect(bad.body.error?.reason).toBe('ACCOUNTING_ASSET_IMAGE_INVALID');

    const approved = await step(admin, 'asset', id, 'submit');
    expect([approved.status, approved.body.error]).toEqual([200, undefined]);

    const move = await call(
      admin,
      '/documents/assetMovement/records',
      send({
        values: {
          purpose: 'transfer',
          transactionDate: new Date().toISOString(),
        },
        lines: { assets: [{ values: { asset: id, targetLocation: yard } }] },
      }),
    );
    expect([move.status, move.body.error]).toEqual([201, undefined]);
    expect(
      (await step(admin, 'assetMovement', move.body.data!.id, 'submit')).status,
    ).toBe(200);

    const home = await call(admin, '/assets/home/board');
    expect([home.status, home.body.error]).toEqual([200, undefined]);
    expect(JSON.stringify(home.body.data)).toContain(adminName);
    const history = await call(admin, `/assets/${id}/movements`);
    expect([history.status, history.body.error]).toEqual([200, undefined]);

    // The report by place of use: the card is in the yard now, and no answer names an account.
    const byLocation = await call(
      admin,
      '/assets/reports/byLocation',
      send({ location: yard }),
    );
    expect([byLocation.status, byLocation.body.error]).toEqual([
      200,
      undefined,
    ]);
    const rows = (byLocation.body.data as unknown as { rows: Row[] }).rows;
    expect(rows.map((row) => row.id)).toContain(id);
    expect(JSON.stringify(byLocation.body)).not.toMatch(ACCOUNT_WORDS);

    // A repair keeps the cost typed by hand and who repaired it, and answers without an account or a journal.
    const repair = await call(
      admin,
      '/documents/assetRepair/records',
      send({
        values: {
          asset: id,
          failureDate: new Date().toISOString(),
          completionDate: new Date().toISOString(),
          repairStatus: 'completed',
          description: 'Hỏng',
          actionsPerformed: 'Thay',
          repairCost: 2_500_000,
          repairedBy: made.body.data!.ownerId,
        },
      }),
    );
    expect([repair.status, repair.body.error]).toEqual([201, undefined]);
    expect(Number(repair.body.data?.repairCost)).toBe(2_500_000);
    expect(JSON.stringify(repair.body)).not.toMatch(ACCOUNT_WORDS);

    const due = await call(
      admin,
      '/assets/reports/maintenanceDue',
      send({ withinDays: 30 }),
    );
    expect([due.status, due.body.error]).toEqual([200, undefined]);

    // The Excel file and the PDF of the two reports: a task in the background, then the file of the finished task.
    const exported = async (body: Record<string, unknown>) => {
      const started = await admin.fetch('/assets/reports/export', send(body));
      if (started.status !== 202) return { status: started.status };
      const taskId = ((await started.json()) as { data: { id: string } }).data
        .id;
      for (let tries = 0; tries < 900; tries += 1) {
        const task = (
          (await (await admin.fetch(`/excel/tasks/${taskId}`)).json()) as {
            data: { status: string };
          }
        ).data;
        if (task.status === 'completed') {
          const file = await admin.fetch(`/excel/tasks/${taskId}/file`);
          return {
            status: 200,
            type: file.headers.get('content-type') ?? '',
            bytes: await file.arrayBuffer(),
          };
        }
        if (!['queued', 'running'].includes(task.status))
          throw new Error(`The export ended as ${task.status}.`);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('The export did not finish.');
    };
    const sheetFile = await exported({
      report: 'byLocation',
      format: 'xlsx',
      language: 'vi',
      filters: { location: yard },
    });
    expect([sheetFile.status, sheetFile.type]).toEqual([
      200,
      expect.stringContaining('spreadsheetml'),
    ]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(sheetFile.bytes as ArrayBuffer);
    const cells = JSON.stringify(book.worksheets[0]!.getSheetValues());
    expect(cells).toContain('Tài sản theo nơi đặt');
    expect(cells).toContain(`Máy cắt ${mark}`);
    expect(cells).toContain(`SN-${mark}`);
    expect(cells).not.toMatch(ACCOUNT_WORDS);
    const pdfFile = await exported({
      report: 'maintenanceDue',
      format: 'pdf',
      language: 'vi',
      filters: { withinDays: '30' },
    });
    expect([pdfFile.status, pdfFile.type]).toEqual([
      200,
      expect.stringContaining('pdf'),
    ]);
    expect(
      Buffer.from(pdfFile.bytes as ArrayBuffer)
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');
    expect(
      (await exported({ report: 'nope', format: 'xlsx', filters: {} })).status,
    ).toBe(400);

    // The accounting paths stay shut, and so does "Khai nguyên giá".
    const declare = await call(
      admin,
      `/assets/${id}/declareCost`,
      send({ netPurchaseAmount: 1000, calculateDepreciation: false }),
    );
    expect(declare.status).toBe(404);
    expect((await call(admin, `/accounting/assets/${id}`)).status).toBe(404);

    // A user with no role: 403 on the reports.
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: 'Member-test-123!',
          }),
        )
      ).status,
    ).toBe(201);
    const stranger = await signIn(testApp, {
      username,
      password: 'Member-test-123!',
    });
    for (const path of ['byLocation', 'maintenanceDue'])
      expect(
        (await call(stranger, `/assets/reports/${path}`, send({}))).status,
      ).toBe(403);
    expect(
      (
        await call(
          stranger,
          '/assets/reports/export',
          send({ report: 'byLocation', filters: {} }),
        )
      ).status,
    ).toBe(403);

    // Not signed in: 401 on the new paths.
    for (const path of ['byLocation', 'maintenanceDue'])
      expect(
        (
          await testApp.fetch(
            new Request(
              `http://localhost${testApp.publicBasePath}/api/assets/reports/${path}`,
              {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  origin: 'http://localhost',
                },
                body: '{}',
              },
            ),
          )
        ).status,
      ).toBe(401);
  });
}
