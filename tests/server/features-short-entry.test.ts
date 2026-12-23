// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { closedBy } from '../../server/features/closed.js';
import { FEATURES } from '../../server/features/manifest.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  rowOf,
  send as plainSend,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { today } from './purchasing-cases.js';

/**
 * "Ô nhập đầy đủ" (`fullEntry`, owner 2026-12-22) left out by a project's ceiling, as erp-qt-mold does: the boxes are gone, and every
 * document of a workshop is still made, confirmed and returned without them. What a hidden box used to give is the server's to fill:
 * the bill date, the purchase date of a card, the warehouses of a work order.
 */
const CEILING = [
  'accounting',
  'salesPos',
  'salesTaxLocations',
  'foreignCurrency',
  'quotations',
  'landedCosts',
  'buyingLists',
  'serialNumbers',
  'traceability',
  'qualityInspection',
  'periodValuation',
  'assetMaintenance',
  'assetStock',
  'fullEntry',
];
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: { disabled: CEILING, accountingRegime: 'TT99' },
  },
});

const send = (body: unknown) => ({
  ...plainSend(body),
  headers: {
    ...plainSend(body).headers,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
});
const name = (word: string) => `${word} ${randomUUID().slice(0, 8)}`;
const daysAgo = (days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Makes a record and confirms it; a refusal shows its reason. */
async function make(
  admin: Session,
  type: string,
  body: Row,
  confirm = true,
): Promise<string> {
  const made = await call(admin, `/documents/${type}/records`, send(body));
  expect([type, made.status, made.body.error]).toEqual([type, 201, undefined]);
  const id = made.body.data!.id;
  if (confirm) {
    const done = await step(admin, type, id, 'submit');
    expect([type, done.status, done.body.error]).toEqual([
      type,
      200,
      undefined,
    ]);
  }
  return id;
}
const items = (rows: Row[]) => ({ items: rows.map((values) => ({ values })) });

test('only a ceiling closes it: no row on the features page, and what it hides is the server’s to fill', ({
  app,
}) => {
  const entry = FEATURES.find((one) => one.key === 'fullEntry')!;
  expect(entry.projectOnly).toBe(true);
  const closed = closedBy(['fullEntry']);
  for (const type of [
    'territory',
    'paymentRequest',
    'taxCategory',
    'assetCategory',
  ])
    expect([type, closed.types.has(type)]).toEqual([type, true]);
  // Nothing hidden is a required field a person can no longer fill, but for the ones the server writes itself.
  const registry = app.container.resolve(documentRegistryToken);
  const asked = Object.entries(closed.hiddenFields).flatMap(([key, hidden]) =>
    hidden.fields
      .filter((field) => {
        const definition = registry.get(key)?.fields[field];
        return definition?.required && definition.default === undefined;
      })
      .map((field) => `${key}.${field}`),
  );
  expect(asked).toEqual(['asset.purchaseDate']);
});

test('the short item form asks neither Kiểm hàng nor the tax industry group', () => {
  const hidden = closedBy(['fullEntry']).hiddenFields.item?.fields ?? [];
  expect(hidden).toEqual(
    expect.arrayContaining([
      'inspectionRequiredBeforePurchase',
      'inspectionRequiredBeforeDelivery',
      'qualityInspectionTemplate',
      'taxIndustryGroup',
    ]),
  );
});

test('the settings page of features never offers it', async ({ app }) => {
  const settings = await app.container.resolve(featuresServiceToken).settings();
  expect(settings.items.map((item) => item.key)).not.toContain('fullEntry');
  await expect(
    app.container.resolve(featuresServiceToken).save('someone', {
      version: settings.version,
      disabled: ['fullEntry'],
    }),
  ).rejects.toMatchObject({ code: 'FEATURE_UNKNOWN' });
});

test('a workshop buys, sells, makes and keeps its machines with the short forms', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const setup = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Xưởng khuôn Minh Phát',
      taxId: '0318245967',
      address: '12 Nguyễn Văn Linh, TP. Hồ Chí Minh',
      fiscalYearStart: `${today.slice(0, 4)}-01-01`,
      industries: ['manufacturing'],
      primaryIndustry: null,
      employeesBand: 'over10',
      revenueBand: null,
      capitalOver3: null,
      selfBooked: false,
      incomeTaxBasis: null,
      regime: null,
      valuationMethod: 'FIFO',
      valuationPeriodKind: null,
      vatMethod: 'deduction',
      enable: [
        'purchasing',
        'purchaseOrdering',
        'stock',
        'sales',
        'manufacturing',
        'fixedAssets',
      ],
    }),
  );
  expect([setup.status, setup.body.error]).toEqual([200, undefined]);

  const store = 'default-warehouse-kho-chung';
  const uom = await create(admin, 'uom', { name: name('Cái') });
  const itemGroup = await create(admin, 'itemGroup', { name: name('Nhóm') });
  const good = (word: string) =>
    create(admin, 'item', { name: name(word), uom, itemGroup });
  const steel = await good('Thép');
  const mould = await good('Khuôn');
  const supplier = await create(admin, 'supplier', { name: name('Thép Bắc') });
  const customer = await create(admin, 'customer', { name: name('Nhựa Nam') });

  // A hidden box is refused like a field that does not exist.
  const refused = await call(
    admin,
    '/documents/customer/records',
    send({ values: { name: name('Khách'), isFrozen: true } }),
  );
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'FIELD_NOT_ALLOWED',
  ]);

  // Mua hàng: the order, then an invoice of last week that takes the goods in. Its one date is the bill date too.
  await make(admin, 'purchaseOrder', {
    values: {
      supplier,
      transactionDate: today,
      scheduleDate: today,
      setWarehouse: store,
    },
    lines: items([{ itemCode: steel, qty: 5, rate: 20_000 }]),
  });
  const day = daysAgo(5) >= `${today.slice(0, 4)}-01-01` ? daysAgo(5) : today;
  const bill = await make(admin, 'purchaseInvoice', {
    values: {
      supplier,
      billNo: `HD-${randomUUID().slice(0, 6)}`,
      postingDate: day,
      setPostingTime: true,
      dueDate: today,
      updateStock: true,
      setWarehouse: store,
    },
    lines: items([
      { itemCode: steel, qty: 100, rate: 20_000, warehouse: store },
    ]),
  });
  const stored = await rowOf(app, 'purchaseInvoices', bill);
  expect(String(stored.billDate).slice(0, 10)).toBe(day);
  expect(String(stored.dueDate).slice(0, 10)).toBe(today);

  // Sản xuất: the order names no workshop; the settings the setup filled give both warehouses.
  const bom = await make(admin, 'bom', {
    values: { itemId: mould, quantity: 1 },
    lines: items([{ itemId: steel, qty: 2 }]),
  });
  const order = await make(admin, 'workOrder', {
    values: { itemId: mould, bomId: bom, qty: 3, sourceWarehouseId: store },
  });
  expect(await rowOf(app, 'workOrders', order)).toMatchObject({
    wipWarehouseId: 'default-warehouse-kho-san-xuat-do-dang',
    fgWarehouseId: 'default-warehouse-kho-thanh-pham',
  });

  // Bán hàng: the order, the note, the invoice with a typed due day.
  await make(admin, 'salesOrder', {
    values: {
      customer,
      transactionDate: today,
      deliveryDate: today,
      setWarehouse: store,
    },
    lines: items([{ itemCode: steel, qty: 1, rate: 50_000 }]),
  });
  await make(admin, 'deliveryNote', {
    values: { customer, postingDate: today, setWarehouse: store },
    lines: items([{ itemCode: steel, qty: 1, rate: 50_000 }]),
  });
  const sale = await make(admin, 'salesInvoice', {
    values: { customer, postingDate: today, dueDate: today },
    lines: items([{ itemCode: steel, qty: 1, rate: 50_000 }]),
  });
  expect(
    String((await rowOf(app, 'salesInvoices', sale)).dueDate).slice(0, 10),
  ).toBe(today);

  // Tài sản: the machine is named on the card; no item, no category, one date.
  const location = await create(admin, 'location', { name: name('Xưởng') });
  const card = await make(admin, 'asset', {
    values: {
      assetName: 'Máy ép nhựa 120 tấn',
      location,
      availableForUseDate: day,
    },
  });
  const machine = await rowOf(app, 'assets', card);
  expect(machine).toMatchObject({
    assetName: 'Máy ép nhựa 120 tấn',
    itemCode: null,
    itemName: null,
    assetCategory: null,
  });
  expect(String(machine.purchaseDate).slice(0, 10)).toBe(day);
  // The day it is put to use moves the purchase date with it on a draft.
  const draft = await make(
    admin,
    'asset',
    { values: { assetName: 'Máy phay', location, availableForUseDate: today } },
    false,
  );
  const moved = await call(
    admin,
    `/documents/asset/records/${draft}`,
    plainSend({ values: { availableForUseDate: day } }, 'PATCH'),
  );
  expect([moved.status, moved.body.error]).toEqual([200, undefined]);
  expect(
    String((await rowOf(app, 'assets', draft)).purchaseDate).slice(0, 10),
  ).toBe(day);
}, 300_000);
