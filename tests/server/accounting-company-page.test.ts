// @vitest-environment node
// docs/design/thiet-lap-cong-ty.md: what a company gets from either circular's chart (the disposal accounts, the
// depreciation cost centre, 413 for the unrealized difference), the address on the company and the logo on a report.
import ExcelJS from 'exceljs';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { applySalesAssetRow } from '../../server/accounting/asset-sale.js';
import { buildLogoXlsx } from '../../server/accounting/reports/output/writers.js';
import { defaultOptions } from '../../server/accounting/reports/output/model.js';
import { reportLogo } from '../../server/print/letter-head.js';
import {
  call,
  connectionOf,
  send,
  test,
  type Row,
} from './accounting-b13-world.js';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

for (const chart of ['vn_tt99_2025', 'vn_tt133_2016'])
  test(`a new company on ${chart} can sell an asset, and keeps 413 for the unrealized difference`, async ({
    app,
    testApp,
  }) => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: chart })))
        .status,
    ).toBe(200);
    const db = connectionOf(app);
    const numbered = async (number: string): Promise<string> =>
      String(
        (
          await db.query
            .selectFrom('accounts')
            .select(['id'])
            .where('accountNumber', '=', number)
            .executeTakeFirstOrThrow<Row>()
        ).id,
      );
    const company = (await call(admin, '/accounting/company')).body.data as Row;
    expect(company.disposalGainAccount).toBe(await numbered('711'));
    expect(company.disposalLossAccount).toBe(await numbered('811'));
    expect(company.depreciationCostCenter).toBe(company.costCenter);
    expect(company.depreciationCostCenter).toBeTruthy();

    // The field offers equity accounts, and the server takes 413.
    const unrealized = await numbered('413');
    const options = await call(
      admin,
      `/accounting/options/account?rootType=equity,income,expense&ids=${unrealized}`,
    );
    expect((options.body.data as Row[]).map((row) => row.id)).toEqual([
      unrealized,
    ]);
    const saved = await call(
      admin,
      '/accounting/company',
      send({ unrealizedExchangeGainLossAccount: unrealized }, 'PUT'),
    );
    expect(saved.status).toBe(200);

    // A sales row of a fixed asset gets past the disposal accounts to the card itself, which does not exist here.
    const sell = async () => {
      const row: Row = { asset: 'no-such-card' };
      await expect(
        applySalesAssetRow({
          tx: db,
          row,
          index: 0,
          item: { isFixedAsset: true },
          isReturn: false,
          returnAgainst: null,
          postingDate: '2026-01-31',
          updateOwn: false,
        }),
      ).rejects.toMatchObject({ reason: 'ACCOUNTING_ASSET_SALE_NOT_APPROVED' });
      return row;
    };
    expect(await sell()).toMatchObject({
      incomeAccount: company.disposalGainAccount,
      costCenter: company.depreciationCostCenter,
    });
    // With no depreciation cost centre the company's default one is used.
    expect(
      (
        await call(
          admin,
          '/accounting/company',
          send({ depreciationCostCenter: null }, 'PUT'),
        )
      ).status,
    ).toBe(200);
    expect(await sell()).toMatchObject({ costCenter: company.costCenter });
  });

test('the address is on the company, and the print header has no settings of its own', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const saved = await call(
    admin,
    '/accounting/company',
    send({ address: '12 Nguyễn Huệ, Quận 1' }, 'PUT'),
  );
  expect(saved.status).toBe(200);
  expect((await call(admin, '/accounting/company')).body.data).toMatchObject({
    address: '12 Nguyễn Huệ, Quận 1',
  });
  expect((await admin.fetch('/print/settings')).status).toBe(404);
});

test('the logo heads a report whose letter head has no picture, in the Excel file too', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const db = connectionOf(app);
  expect(await reportLogo(db, undefined)).toBeUndefined();
  expect(
    (
      await call(
        admin,
        '/accounting/company',
        send({ companyLogo: PIXEL }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  const logo = await reportLogo(db, undefined);
  expect(logo?.image).toBe(PIXEL);
  // A letter head with its own picture wins.
  const own = { text: '', image: PIXEL, height: 40, width: 0 };
  expect(
    await reportLogo(db, { header: own, footer: { ...own, image: '' } }),
  ).toBeUndefined();

  const built = await buildLogoXlsx(
    {
      title: 'Sổ cái',
      tree: false,
      columns: [{ key: 'name', label: 'Tên', type: 'text' }],
      async *rows() {
        yield { cells: { name: 'Một dòng' } };
      },
      logo: logo!,
    },
    defaultOptions('xlsx'),
    async () => undefined,
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(built!.bytes.buffer as ArrayBuffer);
  expect(workbook.worksheets[0]!.getImages()).toHaveLength(1);
  expect(built!.rows).toBe(1);
});
