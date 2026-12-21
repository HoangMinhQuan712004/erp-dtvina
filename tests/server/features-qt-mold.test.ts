// @vitest-environment node
import { expect } from 'vitest';

import {
  closedBy,
  isPathClosed,
} from '../../server/features/closed.js';
import { FEATURES, STARTS_OFF } from '../../server/features/manifest.js';
import {
  checkTaxAndLocation,
  fillTaxAndLocation,
} from '../../server/sales/tax-location.js';
import {
  call,
  connectionOf,
  send,
  test,
  world,
  type Row,
  type Session,
} from './accounting-fx-world.js';

/**
 * The switches a small workshop needs to take parts off (docs/design/tat-phan-he.md, .agents/rules/features.md, "Công tắc cho xưởng"):
 * `salesPos`, `salesTaxLocations`, `periodValuation`, `assetMaintenance`, and the period costing of Sản xuất going with `accounting`.
 */
const NEW_KEYS = [
  'salesPos',
  'salesTaxLocations',
  'periodValuation',
  'assetMaintenance',
] as const;

const feature = (key: string) => FEATURES.find((one) => one.key === key)!;

test('the four new switches hang on their subsystem, start on, and close what they own', () => {
  expect(NEW_KEYS.map((key) => [key, feature(key).kind, feature(key).parent])).toEqual([
    ['salesPos', 'item', 'sales'],
    ['salesTaxLocations', 'item', 'sales'],
    ['periodValuation', 'item', 'stock'],
    ['assetMaintenance', 'item', 'fixedAssets'],
  ]);
  // The behaviour of today is kept: none of them starts off.
  for (const key of NEW_KEYS) expect(STARTS_OFF).not.toContain(key);

  const pos = closedBy(['salesPos']);
  expect(pos.hiddenFields.salesInvoice?.fields).toEqual(['isPos', 'paymentSource']);
  expect(isPathClosed(pos, 'sales/invoicePaymentSources')).toBe(true);
  expect(isPathClosed(pos, 'sales/paymentSources')).toBe(false);
  expect(isPathClosed(pos, 'documents/salesInvoice/records')).toBe(false);

  const tax = closedBy(['salesTaxLocations']);
  expect([...tax.types].sort()).toEqual(['businessLocation', 'taxIndustryGroup']);
  expect(isPathClosed(tax, 'documents/businessLocation/records')).toBe(true);
  expect(tax.hiddenFields.item?.fields).toEqual(['taxIndustryGroup']);
  expect(tax.hiddenFields.salesInvoice).toEqual({
    fields: ['businessLocation'],
    lines: { items: ['taxIndustryGroup'] },
  });
  expect(tax.hiddenFields.deliveryNote?.fields).toEqual(['businessLocation']);

  const period = closedBy(['periodValuation']);
  expect(period.types.has('stockPeriodClosing')).toBe(true);
  expect(period.permissions.has('stock.valuationPeriods')).toBe(true);
  expect(period.permissions.has('stock.periodClosing')).toBe(true);
  expect(period.routes.has('stockPeriods')).toBe(true);
  expect(period.jobs.has('stockPeriod')).toBe(true);
  for (const path of [
    'stock/valuation/periods',
    'stock/valuation/periods/2026-01/close',
    'stock/period-closings/x/run',
  ])
    expect([path, isPathClosed(period, path)]).toEqual([path, true]);
  // The retail margins and standard costs are other things: they stay.
  expect(isPathClosed(period, 'stock/valuation/retail-margins')).toBe(false);
  expect(isPathClosed(period, 'stock/items')).toBe(false);

  const care = closedBy(['assetMaintenance']);
  expect([...care.types].sort()).toEqual([
    'assetMaintenance',
    'assetMaintenanceLog',
    'assetRepair',
    'maintenanceTeam',
  ]);
  expect(care.jobs.has('assets')).toBe(true);
  expect(care.routes.has('assetsReportMaintenanceDue')).toBe(true);
  expect(care.hiddenFields.asset?.fields).toEqual(['maintenanceRequired']);
  expect(isPathClosed(care, 'assets/reports/maintenanceDue')).toBe(true);
  expect(isPathClosed(care, 'assets/reports/options/maintenanceTeam')).toBe(true);
  expect(isPathClosed(care, 'assets/reports/byLocation')).toBe(false);
  expect(isPathClosed(care, 'assets/reports/options/location')).toBe(false);
  // The cards stay: asset, its movements, its places.
  expect(care.types.has('asset')).toBe(false);

  // Each follows its parent.
  expect(closedBy(['sales']).has('salesPos')).toBe(true);
  expect(closedBy(['sales']).has('salesTaxLocations')).toBe(true);
  expect(closedBy(['stock']).has('periodValuation')).toBe(true);
  expect(closedBy(['stock']).types.has('stockPeriodClosing')).toBe(true);
  expect(closedBy(['fixedAssets']).has('assetMaintenance')).toBe(true);
  expect(closedBy(['fixedAssets']).types.has('assetRepair')).toBe(true);
});

test('Kế toán off closes the period costing of Sản xuất, its books and the fixed-overhead marks', () => {
  const books = closedBy(['accounting']);
  expect(books.types.has('productionCosting')).toBe(true);
  expect(books.permissions.has('manufacturing.fixedOverheads')).toBe(true);
  expect(books.routes.has('manufacturingFixedOverheads')).toBe(true);
  for (const path of [
    'manufacturing/costings/x/run',
    'manufacturing/costings/x/books',
    'manufacturing/costings/x/books/ledger',
    'manufacturing/costings/x/books/ledger.xlsx',
    'manufacturing/costings/x/books/cards.xlsx',
    'manufacturing/fixedOverheads',
    'documents/productionCosting/records',
  ])
    expect([path, isPathClosed(books, path)]).toEqual([path, true]);
  // The rest of Sản xuất runs without the books.
  for (const path of [
    'manufacturing/workOrders/preview',
    'manufacturing/boms/x/usage',
    'documents/workOrder/records',
    'documents/jobCard/records',
  ])
    expect([path, isPathClosed(books, path)]).toEqual([path, false]);
  // With nothing off, nothing of it is closed.
  expect(isPathClosed(closedBy([]), 'manufacturing/costings/x/run')).toBe(false);
});

test('without the tax groups and locations an invoice neither fills nor checks them', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const off = { has: (key: string) => key === 'salesTaxLocations' } as never;
  const header: Row = { postingDate: '2026-03-10', taxMode: 'plain' };
  const rows: Row[] = [{ itemCode: w.item }];
  expect(await fillTaxAndLocation(connection, header, rows, off)).toEqual({});
  expect(header.businessLocation).toBeUndefined();
  expect(rows[0]!.taxIndustryGroup).toBeUndefined();
  // A plain invoice would need a group on the line; with the switch off it does not.
  await expect(checkTaxAndLocation(connection, header, rows, off)).resolves.toBeUndefined();
});

const state = async (session: Session) =>
  (await call(session, '/features/settings')).body.data as unknown as {
    version: number;
    items: (Row & { key: string; blockers: { code: string }[] })[];
  };
const save = async (session: Session, disabled: string[]) =>
  call(
    session,
    '/features/settings',
    send({ version: (await state(session)).version, disabled }, 'PUT'),
  );
const hidden = async (session: Session) =>
  (await call(session, '/features')).body.data as unknown as {
    disabled: string[];
    hiddenFields: Record<string, { fields?: string[] }>;
  };
const reason = async (session: Session, url: string, body?: unknown) => {
  const reply = await call(session, url, body ? send(body) : undefined);
  return [reply.status === 404, reply.body.error?.reason];
};
const shut = [true, 'FEATURE_OFF'];

test('each new switch off: its ways in answer 404 FEATURE_OFF, the rest stays, and on again opens them', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const answers = async () => ({
    paySources: await reason(w.admin, '/sales/invoicePaymentSources'),
    location: await reason(w.admin, '/documents/businessLocation/records'),
    group: await reason(w.admin, '/documents/taxIndustryGroup/records'),
    periods: await reason(w.admin, '/stock/valuation/periods'),
    closing: await reason(w.admin, '/documents/stockPeriodClosing/records'),
    margins: await reason(w.admin, '/stock/valuation/retail-margins'),
    team: await reason(w.admin, '/documents/maintenanceTeam/records'),
    log: await reason(w.admin, '/documents/assetMaintenanceLog/records'),
    repair: await reason(w.admin, '/documents/assetRepair/records'),
    due: await reason(w.admin, '/assets/reports/maintenanceDue', {}),
    teams: await reason(w.admin, '/assets/reports/options/maintenanceTeam'),
    byPlace: await reason(w.admin, '/assets/reports/byLocation', {}),
    exportDue: await reason(w.admin, '/assets/reports/export', {
      report: 'maintenanceDue',
    }),
    exportPlace: await reason(w.admin, '/assets/reports/export', {
      report: 'byLocation',
    }),
    cards: await reason(w.admin, '/documents/asset/records'),
    costing: await reason(w.admin, '/documents/productionCosting/records'),
  });
  expect((await save(w.admin, [])).status).toBe(200);
  const open = await answers();
  for (const [name, answer] of Object.entries(open))
    expect([name, answer]).toEqual([name, [false, answer[1]]]);
  expect(Object.values(open).filter((answer) => answer[1] === 'FEATURE_OFF')).toEqual([]);

  // Bán hàng: the counter payment.
  expect((await save(w.admin, ['salesPos'])).status).toBe(200);
  let now = await answers();
  expect(now.paySources).toEqual(shut);
  expect(now.location).toEqual(open.location);
  expect((await hidden(w.admin)).hiddenFields.salesInvoice?.fields).toEqual([
    'isPos',
    'paymentSource',
  ]);

  // Bán hàng: tax groups and places.
  expect((await save(w.admin, ['salesTaxLocations'])).status).toBe(200);
  now = await answers();
  expect([now.location, now.group]).toEqual([shut, shut]);
  expect(now.paySources).toEqual(open.paySources);
  const fields = (await hidden(w.admin)).hiddenFields;
  expect(fields.item?.fields).toEqual(['taxIndustryGroup']);
  expect(fields.deliveryNote?.fields).toEqual(['businessLocation']);

  // Kho: the period close. The retail margins stay.
  expect((await save(w.admin, ['periodValuation'])).status).toBe(200);
  now = await answers();
  expect([now.periods, now.closing]).toEqual([shut, shut]);
  expect(now.margins).toEqual(open.margins);

  // Tài sản: maintenance and repairs; the cards and the report by place stay.
  expect((await save(w.admin, ['assetMaintenance'])).status).toBe(200);
  now = await answers();
  expect([now.team, now.log, now.repair, now.due, now.teams, now.exportDue]).toEqual(
    Array(6).fill(shut),
  );
  expect([now.byPlace, now.exportPlace, now.cards]).toEqual([
    open.byPlace,
    open.exportPlace,
    open.cards,
  ]);
  expect((await hidden(w.admin)).hiddenFields.asset?.fields).toEqual(['maintenanceRequired']);

  // Kế toán off: the period costing.
  expect((await save(w.admin, ['accounting'])).status).toBe(200);
  now = await answers();
  expect(now.costing).toEqual(shut);
  expect(
    (await reason(w.admin, '/manufacturing/costings/x/books')) [1],
  ).toBe('FEATURE_OFF');
  expect((await reason(w.admin, '/manufacturing/fixedOverheads'))[1]).toBe('FEATURE_OFF');

  // On again: everything answers as at the start.
  expect((await save(w.admin, [])).status).toBe(200);
  expect(await answers()).toEqual(open);
  expect((await hidden(w.admin)).disabled).toEqual([]);
});

test('the period close cannot be switched off while the company counts stock by period or an item waits for the close', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const company = (set: Row) =>
    connectionOf(app)
      .query.updateTable('companies')
      .set(set)
      .where('id', '=', 'main')
      .execute();
  expect((await save(w.admin, [])).status).toBe(200);
  const kept = (
    await connectionOf(app)
      .query.selectFrom('companies')
      .select(['inventoryAccountingMethod', 'valuationMethod'])
      .where('id', '=', 'main')
      .execute<Row>()
  )[0]!;
  const codes = async () =>
    (await state(w.admin)).items
      .find((item) => item.key === 'periodValuation')!
      .blockers.map((blocker) => blocker.code);
  expect(await codes()).toEqual([]);
  await company({ inventoryAccountingMethod: 'periodic' });
  try {
    expect(await codes()).toEqual(['PERIOD_METHOD_IN_USE']);
    const refused = await save(w.admin, ['periodValuation']);
    expect([refused.status, refused.body.error?.reason]).toEqual([409, 'FEATURE_BLOCKED']);
    expect((await hidden(w.admin)).disabled).toEqual([]);
  } finally {
    await company({ inventoryAccountingMethod: kept.inventoryAccountingMethod });
  }
  await company({ valuationMethod: 'Weighted Average (Period)' });
  try {
    expect(await codes()).toEqual(['PERIOD_METHOD_IN_USE']);
  } finally {
    await company({ valuationMethod: kept.valuationMethod });
  }
  expect(await codes()).toEqual([]);
  expect((await save(w.admin, [])).status).toBe(200);
});
