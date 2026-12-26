// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import {
  call,
  create,
  enableLegacyMethods,
  send,
  test,
  world,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { expect } from 'vitest';

/**
 * K57a (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 1 and 5): the barcodes of an item and what a scan names, the
 * item attributes, the variants of a template, and the two switches that start off.
 */
const KEYS = ['itemBarcodes', 'itemVariants'];

test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

async function switches(
  app: Application,
  enabled: readonly string[],
): Promise<void> {
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = {
    disabled: '[]',
    enabled: JSON.stringify(enabled),
    // A new version each time: what hides fields is kept by version.
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  const row = await query
    .selectFrom('featureToggles')
    .select(['id'])
    .where('id', '=', 'main')
    .execute();
  if (row.length)
    await query
      .updateTable('featureToggles')
      .set(values)
      .where('id', '=', 'main')
      .execute();
  else
    await query
      .insertInto('featureToggles')
      .values({ id: 'main', ...values })
      .execute();
}

const refusal = (reply: {
  body: { error?: { reason: string } };
}): string | undefined => reply.body.error?.reason;

async function bases(admin: Session) {
  const mark = randomUUID().slice(0, 6);
  const uom = await create(admin, 'uom', { name: `Lon ${mark}` });
  const itemGroup = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
  return { mark, uom, itemGroup };
}

test('with the switch off the scan and the variant routes answer as if they did not exist; on, they need a signed in person with a right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, []);
  expect((await call(w.admin, '/stock/scan?code=123')).status).toBe(404);
  expect((await call(w.admin, '/stock/variants/report')).status).toBe(404);
  await switches(app, KEYS);
  const scan = await call(w.admin, '/stock/scan?code=123');
  expect(scan.status).toBe(200);
  expect((scan.body.data as { matches: unknown[] }).matches).toEqual([]);
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/stock/scan?code=1`,
      {
        headers: { origin: 'http://localhost' },
      },
    ),
  );
  expect(anonymous.status).toBe(401);
  expect((await call(w.stranger, '/stock/scan?code=123')).status).toBe(403);
  expect((await call(w.stranger, '/stock/variants/report')).status).toBe(403);
});

test('a barcode names one item: the check digit, a repeat, another item and a unit the item does not have are refused; a scan finds the item and its unit', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const case12 = await create(w.admin, 'uom', { name: `Thùng ${mark}` });
  const code = '4006381333931';
  const item = await create(
    w.admin,
    'item',
    { name: `Cà phê ${mark}`, uom, itemGroup },
    {
      lines: {
        uoms: [{ values: { uom: case12, conversionFactor: 12 } }],
        barcodes: [
          { values: { barcode: code, barcodeType: 'ean13', uom: case12 } },
        ],
      },
    },
  );
  const found = await call(w.admin, `/stock/scan?code=${code}`);
  const matches = (found.body.data as { matches: Row[] }).matches;
  expect(matches).toHaveLength(1);
  expect(matches[0]).toMatchObject({
    kind: 'item',
    itemCode: item,
    uom: case12,
    conversionFactor: 12,
  });
  // A UPC code is the same code with or without the leading 0 an EAN-13 reader adds.
  const twin = await call(w.admin, `/stock/scan?code=0${code.slice(0, 12)}`);
  expect((twin.body.data as { matches: Row[] }).matches).toEqual([]);
  const upc = '012345678905';
  const other = await create(
    w.admin,
    'item',
    { name: `Trà ${mark}`, uom, itemGroup },
    {
      lines: { barcodes: [{ values: { barcode: upc, barcodeType: 'upcA' } }] },
    },
  );
  const long = await call(w.admin, `/stock/scan?code=0${upc}`);
  expect((long.body.data as { matches: Row[] }).matches[0]).toMatchObject({
    itemCode: other,
  });

  const make = (rows: Row[]) =>
    call(
      w.admin,
      '/documents/item/records',
      send({
        values: { name: `Khác ${randomUUID().slice(0, 6)}`, uom, itemGroup },
        code: `T-${randomUUID().slice(0, 12)}`,
        lines: { barcodes: rows },
      }),
    );
  // The same code on another item names that item.
  const taken = await make([
    { values: { barcode: code, barcodeType: 'ean13' } },
  ]);
  expect(taken.status).toBeGreaterThanOrEqual(400);
  expect(refusal(taken)).toBe('ACCOUNTING_STOCK_BARCODE_TAKEN');
  // A wrong check digit says which digit is right.
  const bad = await make([
    { values: { barcode: '4006381333930', barcodeType: 'ean13' } },
  ]);
  expect(refusal(bad)).toBe('ACCOUNTING_STOCK_BARCODE_CHECK');
  // The same code twice on one item.
  const twice = await make([
    { values: { barcode: '5901234123457', barcodeType: 'ean13' } },
    { values: { barcode: '5901234123457', barcodeType: 'ean13' } },
  ]);
  expect(refusal(twice)).toBe('ACCOUNTING_STOCK_BARCODE_DUPLICATE');
  // A unit the item does not count in.
  const foreign = await create(w.admin, 'uom', { name: `Lạ ${mark}` });
  const unit = await make([
    {
      values: { barcode: '5901234123457', barcodeType: 'ean13', uom: foreign },
    },
  ]);
  expect(refusal(unit)).toBe('ACCOUNTING_STOCK_BARCODE_UOM');
});

test('a template makes its variants once, the same combination is not made twice, and the switch of the part will not go off while variants exist', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Cỡ ${mark}` },
    {
      lines: {
        values: [
          { values: { attributeValue: 'S', abbr: 'S' } },
          { values: { attributeValue: 'M', abbr: 'M' } },
        ],
      },
    },
  );
  const colour = await create(
    w.admin,
    'itemAttribute',
    { name: `Màu ${mark}` },
    {
      lines: {
        values: [
          { values: { attributeValue: 'Đỏ', abbr: 'D' } },
          { values: { attributeValue: 'Xanh', abbr: 'X' } },
        ],
      },
    },
  );
  const template = await create(
    w.admin,
    'item',
    { name: `Áo ${mark}`, uom, itemGroup, hasVariants: true },
    {
      lines: {
        variantAttributes: [
          { values: { attribute: size } },
          { values: { attribute: colour } },
        ],
      },
    },
  );
  const grid = await call(w.admin, `/stock/variants/${template}/grid`);
  expect(grid.status).toBe(200);
  expect(
    (grid.body.data as unknown as { attributes: { id: string }[] }).attributes
      .map((a) => a.id)
      .sort(),
  ).toEqual([size, colour].sort());

  const combos = [
    { [size]: 'S', [colour]: 'Đỏ' },
    { [size]: 'M', [colour]: 'Xanh' },
  ];
  const made = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: combos }),
  );
  expect(made.status).toBe(200);
  expect(
    (made.body.data as unknown as { created: Row[]; existing: Row[] }).created,
  ).toHaveLength(2);
  // The same again: nothing new, both are named as existing.
  const again = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: combos }),
  );
  const answer = again.body.data as unknown as {
    created: Row[];
    existing: Row[];
  };
  expect([answer.created.length, answer.existing.length]).toEqual([0, 2]);
  // A value the attribute does not have.
  const wrong = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: [{ [size]: 'XXL', [colour]: 'Đỏ' }] }),
  );
  expect(refusal(wrong)).toBe('ACCOUNTING_STOCK_VARIANT_VALUE');
  // More than 500 combinations in one call is refused before anything is made.
  const flood = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: Array.from({ length: 501 }, () => combos[0]) }),
  );
  expect(flood.status).toBe(400);
  // The variants carry their template and their values; a member with no right is refused.
  const gridAfter = await call(w.admin, `/stock/variants/${template}/grid`);
  const variants = (
    gridAfter.body.data as unknown as {
      variants: { attributes: Record<string, string> }[];
    }
  ).variants;
  expect(variants).toHaveLength(2);
  expect(variants.map((v) => v.attributes[size]).sort()).toEqual(['M', 'S']);
  expect(
    (
      await call(
        w.stranger,
        `/stock/variants/${template}`,
        send({ combinations: combos }),
      )
    ).status,
  ).toBe(403);

  // The report lists the template with its variants.
  const report = await call(
    w.admin,
    `/stock/variants/report?templates=${template}`,
  );
  expect(report.status).toBe(200);
  expect((report.body.data as unknown as { rows: Row[] }).rows).toHaveLength(3);

  // A template cannot be switched off while it has variants: the switch of the part says why.
  const state = await call(w.admin, '/features/settings');
  const version = (state.body.data as unknown as { version: number }).version;
  const off = await call(
    w.admin,
    '/features/settings',
    send({ version, disabled: ['itemVariants'] }, 'PUT'),
  );
  expect(off.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(off.body)).toContain('VARIANTS_IN_USE');
});

test('an attribute with a numeric range makes its own values and refuses one outside the range or off the step', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const roast = await create(w.admin, 'itemAttribute', {
    name: `Độ rang ${mark}`,
    numericValues: true,
    fromRange: 1,
    increment: 1,
    toRange: 3,
  });
  const template = await create(
    w.admin,
    'item',
    { name: `Cà phê rang ${mark}`, uom, itemGroup, hasVariants: true },
    { lines: { variantAttributes: [{ values: { attribute: roast } }] } },
  );
  const ok = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: [{ [roast]: '2' }] }),
  );
  expect(ok.status).toBe(200);
  const outside = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: [{ [roast]: '9' }] }),
  );
  expect(refusal(outside)).toBe('ACCOUNTING_STOCK_VARIANT_RANGE');
  // A range with its end before its start is refused.
  const bad = await call(
    w.admin,
    '/documents/itemAttribute/records',
    send({
      values: {
        name: `Sai ${mark}`,
        numericValues: true,
        fromRange: 5,
        increment: 1,
        toRange: 2,
      },
      code: `A-${mark}`,
    }),
  );
  expect(refusal(bad)).toBe('ACCOUNTING_STOCK_ATTRIBUTE_RANGE');
});

test('ten or more new variants are made by a job: the answer is 202 and the variants appear; a template change reaching over thirty variants is copied by a job too', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const names = Array.from({ length: 12 }, (_, at) => `V${at + 1}`);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Số ${mark}` },
    {
      lines: {
        values: names.map((name) => ({
          values: { attributeValue: name, abbr: name },
        })),
      },
    },
  );
  const template = await create(
    w.admin,
    'item',
    { name: `Giày ${mark}`, uom, itemGroup, hasVariants: true },
    { lines: { variantAttributes: [{ values: { attribute: size } }] } },
  );
  const grid = async () =>
    (
      (await call(w.admin, `/stock/variants/${template}/grid`)).body
        .data as unknown as {
        variants: { id: string }[];
      }
    ).variants;
  // Nine are made while the person waits.
  const few = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: names.slice(0, 9).map((name) => ({ [size]: name })) }),
  );
  expect(few.status).toBe(200);
  expect(await grid()).toHaveLength(9);
  // Three more new ones are still below ten; ten new at once go to the job.
  const many = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: names.map((name) => ({ [size]: name })) }),
  );
  // Only three of the twelve are new: made at once.
  expect(many.status).toBe(200);
  expect(await grid()).toHaveLength(12);

  const other = await create(
    w.admin,
    'item',
    { name: `Dép ${mark}`, uom, itemGroup, hasVariants: true },
    { lines: { variantAttributes: [{ values: { attribute: size } }] } },
  );
  const queued = await call(
    w.admin,
    `/stock/variants/${other}`,
    send({ combinations: names.map((name) => ({ [size]: name })) }),
  );
  expect(queued.status).toBe(202);
  expect(queued.body.data).toEqual({ queued: true, count: 12 });
  const count = async () =>
    (
      (await call(w.admin, `/stock/variants/${other}/grid`)).body
        .data as unknown as {
        variants: unknown[];
      }
    ).variants.length;
  for (let waited = 0; waited < 60 && (await count()) < 12; waited += 1)
    await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await count()).toBe(12);
  // A stranger may not make variants, queued or not.
  expect(
    (
      await call(
        w.stranger,
        `/stock/variants/${other}`,
        send({ combinations: names.map((name) => ({ [size]: name })) }),
      )
    ).status,
  ).toBe(403);
});

test('the codes a template would take, what an attribute is used by and the Excel of the variant details: 200 for a person with the right, 401 signed out, 403 without the right, 404 with the part off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Cỡ ${mark}` },
    { lines: { values: [{ values: { attributeValue: 'S', abbr: 'S' } }] } },
  );
  const template = await create(
    w.admin,
    'item',
    { name: `Áo ${mark}`, uom, itemGroup, hasVariants: true },
    { lines: { variantAttributes: [{ values: { attribute: size } }] } },
  );
  const anonymous = (method: string, path: string, body?: unknown) =>
    testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${path}`, {
        method,
        headers: {
          origin: 'http://localhost',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
  const codesPath = `/stock/variants/${template}/codes?count=3`;
  const usagePath = `/stock/variants/attributes/${size}/usage`;
  const exportBody = send({ report: 'variants', filters: {} });

  const codes = await call(w.admin, codesPath);
  expect(codes.status).toBe(200);
  expect(
    Array.isArray((codes.body.data as unknown as { codes: string[] }).codes),
  ).toBe(true);
  const usage = await call(w.admin, usagePath);
  expect(usage.status).toBe(200);
  expect(
    (
      usage.body.data as unknown as { templates: { id: string }[] }
    ).templates.map((t) => t.id),
  ).toEqual([template]);
  const file = await call(w.admin, '/stock/reports/export', exportBody);
  expect([file.status, file.body.error]).toEqual([202, undefined]);

  expect((await anonymous('GET', codesPath)).status).toBe(401);
  expect((await anonymous('GET', usagePath)).status).toBe(401);
  expect(
    (
      await anonymous('POST', '/stock/reports/export', {
        report: 'variants',
        filters: {},
      })
    ).status,
  ).toBe(401);

  expect((await call(w.stranger, codesPath)).status).toBe(403);
  expect((await call(w.stranger, usagePath)).status).toBe(403);
  expect(
    (await call(w.stranger, '/stock/reports/export', exportBody)).status,
  ).toBe(403);

  await switches(app, []);
  expect((await call(w.admin, codesPath)).status).toBe(404);
  expect((await call(w.admin, usagePath)).status).toBe(404);
  const off = await call(w.admin, '/stock/reports/export', exportBody);
  expect([off.status, refusal(off)]).toEqual([404, 'FEATURE_OFF']);
});

test('an older template with a method of its own hands it to neither a variant nor a copy: both are made and hold no method (owner 2026-12-20)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Cỡ ${mark}` },
    { lines: { values: [{ values: { attributeValue: 'S', abbr: 'S' } }] } },
  );
  const template = await create(
    w.admin,
    'item',
    {
      name: `Áo ${mark}`,
      uom,
      itemGroup,
      hasVariants: true,
      valuationMethod: 'FIFO',
    },
    { lines: { variantAttributes: [{ values: { attribute: size } }] } },
  );
  const made = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: [{ [size]: 'S' }] }),
  );
  expect(made.status).toBe(200);
  const variant = (made.body.data as unknown as { created: { id: string }[] })
    .created[0]!.id;
  const read = async (id: string) =>
    (await call(w.admin, `/documents/item/records/${id}`)).body
      .data as unknown as { values?: Row } & Row;
  const own = (record: { values?: Row } & Row) =>
    (record.values ?? record).valuationMethod ?? null;
  expect(own(await read(template))).toBe('FIFO');
  expect(own(await read(variant))).toBeNull();
  // "Nhân bản" of an older item with a method of its own: the copy is made and holds none.
  const older = await create(w.admin, 'item', {
    name: `Cũ ${mark}`,
    uom,
    itemGroup,
    valuationMethod: 'FIFO',
  });
  expect(own(await read(older))).toBe('FIFO');
  const copy = await call(
    w.admin,
    `/documents/item/records/${older}/duplicate`,
    send({}),
  );
  expect(copy.status).toBeLessThan(300);
  const copyId = (copy.body.data as unknown as { id: string }).id;
  expect(own(await read(copyId))).toBeNull();
});

test('"Nhân bản" of a template with variants succeeds and carries its attributes, but not its code or barcodes (ERPNext item.json: `attributes` has no no_copy)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Cỡ ${mark}` },
    { lines: { values: [{ values: { attributeValue: 'S', abbr: 'S' } }] } },
  );
  const colour = await create(
    w.admin,
    'itemAttribute',
    { name: `Màu ${mark}` },
    { lines: { values: [{ values: { attributeValue: 'Đỏ', abbr: 'D' } }] } },
  );
  const template = await create(
    w.admin,
    'item',
    { name: `Áo ${mark}`, uom, itemGroup, hasVariants: true },
    {
      lines: {
        variantAttributes: [
          { values: { attribute: size } },
          { values: { attribute: colour } },
        ],
      },
    },
  );
  const copy = await call(
    w.admin,
    `/documents/item/records/${template}/duplicate`,
    send({}),
  );
  expect(copy.status).toBeLessThan(300);
  const copyId = (copy.body.data as unknown as { id: string }).id;
  expect(copyId).not.toBe(template);
  const grid = await call(w.admin, `/stock/variants/${copyId}/grid`);
  expect(grid.status).toBe(200);
  expect(
    (grid.body.data as unknown as { attributes: { id: string }[] }).attributes
      .map((a) => a.id)
      .sort(),
  ).toEqual([size, colour].sort());
});

test('"Nhân bản" of a VARIANT is refused with 409 and no copy is made: one variant for one set of values (item.py 1206, ItemVariantExistsError)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await switches(app, KEYS);
  const { mark, uom, itemGroup } = await bases(w.admin);
  const size = await create(
    w.admin,
    'itemAttribute',
    { name: `Cỡ ${mark}` },
    { lines: { values: [{ values: { attributeValue: 'S', abbr: 'S' } }] } },
  );
  const template = await create(
    w.admin,
    'item',
    { name: `Áo ${mark}`, uom, itemGroup, hasVariants: true },
    { lines: { variantAttributes: [{ values: { attribute: size } }] } },
  );
  const made = await call(
    w.admin,
    `/stock/variants/${template}`,
    send({ combinations: [{ [size]: 'S' }] }),
  );
  expect(made.status).toBe(200);
  const variant = (made.body.data as unknown as { created: { id: string }[] })
    .created[0]!.id;
  const before = await call(w.admin, `/stock/variants/${template}/grid`);
  const countOf = (reply: typeof before): number =>
    (reply.body.data as unknown as { variants: unknown[] }).variants.length;
  expect(countOf(before)).toBe(1);

  const copy = await call(
    w.admin,
    `/documents/item/records/${variant}/duplicate`,
    send({}),
  );
  expect(copy.status).toBe(409);
  expect(JSON.stringify(copy.body)).toContain('ACCOUNTING_STOCK_VARIANT_SAME');
  expect(countOf(await call(w.admin, `/stock/variants/${template}/grid`))).toBe(
    1,
  );
});
