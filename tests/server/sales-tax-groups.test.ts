// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect } from 'vitest';

import { LEGAL_ROWS } from '../../database/main/seeds/202612220300_legal_parameters.js';
import {
  TAX_INDUSTRY_EFFECTIVE_FROM,
  TAX_INDUSTRY_SEED,
} from '../../database/main/seeds/202612270810_sales_tax_industry_groups.js';
import { taxIndustryRateOn } from '../../server/sales/tax-industry.js';
import { checkTaxAndLocation, fillTaxAndLocation } from '../../server/sales/tax-location.js';

import {
  anonymous,
  call,
  connectionOf,
  create,
  send,
  test,
  world,
} from './accounting-fx-world.js';

/**
 * Bán hàng đợt 6 (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md): the four tax industry groups of Điều 12 khoản 2 Luật GTGT with their
 * rates, and the business locations. The first test reads the law's own text and fails when a name, a rate or a line number of the seed differs.
 */

const SOURCES = path.resolve(import.meta.dirname, '../../storage/legal-sources/mua-hang');
const linesOf = (file: string): string[] =>
  readFileSync(path.join(SOURCES, file), 'utf8').split(/\r?\n/u);

test('the four groups, their names and rates are the words of Điều 12 khoản 2 of the VAT law, line by line', () => {
  const law = linesOf('vbhn114-luat-gtgt.txt');
  // :152 is the heading of Điều 12, :156 its khoản 2, :162 the "Tỷ lệ %" point.
  expect(law[151]).toBe('Điều 12. Phương pháp tính trực tiếp');
  expect(law[155]).toMatch(/^2\. Số thuế giá trị gia tăng phải nộp theo phương pháp tính trực tiếp theo doanh thu/u);
  expect(law[161]).toBe('b) Tỷ lệ % để tính thuế giá trị gia tăng được quy định như sau:');
  expect(TAX_INDUSTRY_SEED).toHaveLength(4);
  for (const [index, group] of TAX_INDUSTRY_SEED.entries()) {
    // The order of the law: b1 is :163 and G1, b4 is :166 and G4.
    expect(group.line).toBe(163 + index);
    expect(group.code).toBe(`G${index + 1}`);
    expect(law[group.line - 1]).toBe(`b${index + 1}) ${group.name}: ${group.rate}%;`);
  }
  // The day: Điều 18 khoản 1, and the law's own start (:7).
  expect(law[240]).toContain('Luật này có hiệu lực thi hành từ ngày 01 tháng 7 năm 2025');
  expect(law[6]).toContain('có hiệu lực kể từ ngày 01 tháng 7 năm 2025');
  expect(TAX_INDUSTRY_EFFECTIVE_FROM).toBe('2025-07-01');
  // The same numbers and day as the legal parameters of the company type.
  const legal = ['goods', 'service', 'production', 'other'].map((kind) =>
    LEGAL_ROWS.find((row) => row.key === `vat.directRate.${kind}`),
  );
  for (const [index, row] of legal.entries()) {
    expect(row?.numericValue).toBe(TAX_INDUSTRY_SEED[index]!.rate);
    expect(row?.effectiveFrom).toBe(TAX_INDUSTRY_EFFECTIVE_FROM);
  }
});

test('no article of NĐ254/2026 gives the code of a business location a form: the only words are at :582 and name no format', () => {
  const decree = linesOf('nd254-2026.txt');
  const line = decree[581] ?? '';
  expect(line).toContain('thể hiện rõ tên, mã, địa chỉ địa điểm kinh doanh trên hóa đơn');
  expect(line).toContain('mã, địa chỉ địa điểm kinh doanh do cơ quan có thẩm quyền cấp');
  // Whatever else names the place, none of the lines gives a length, a pattern or a number of digits for it.
  const named = decree.filter((text) => /mã (địa điểm|nơi bán|cửa hàng)/iu.test(text));
  expect(named).toEqual([]);
});

test('the seed made the four groups with a rate each; a rate added later changes no earlier day', async ({ app }) => {
  const connection = connectionOf(app);
  const rows = await connection.query
    .selectFrom('taxIndustryGroups')
    .select(['id', 'code', 'name'])
    .where('code', 'in', ['G1', 'G2', 'G3', 'G4'])
    .orderBy('code')
    .execute<{ id: string; code: string; name: string }>();
  expect(rows.map((row) => [row.code, row.name])).toEqual(
    TAX_INDUSTRY_SEED.map((group) => [group.code, group.name]),
  );
  for (const [index, row] of rows.entries()) {
    const seeded = TAX_INDUSTRY_SEED[index]!;
    // Before the law took effect no rate applies; from the day, the law's rate.
    expect(await taxIndustryRateOn(connection, row.id, 'vat', '2025-06-30')).toBeNull();
    expect(await taxIndustryRateOn(connection, row.id, 'vat', '2025-07-01')).toEqual({
      rate: seeded.rate,
      effectiveFrom: '2025-07-01',
    });
    expect(await taxIndustryRateOn(connection, row.id, 'pit', '2026-06-01')).toBeNull();
  }
  // A new rate from a later day: the day before it keeps the old rate.
  const first = rows[0]!;
  await connection.query
    .insertInto('taxIndustryRates')
    .values({
      id: `${first.id}-vat-2099-01-01`,
      documentId: first.id,
      sort: 9,
      kind: 'vat',
      rate: 1.5,
      effectiveFrom: '2099-01-01',
    })
    .execute();
  try {
    expect((await taxIndustryRateOn(connection, first.id, 'vat', '2098-12-31'))?.rate).toBe(1);
    expect((await taxIndustryRateOn(connection, first.id, 'vat', '2099-01-01'))?.rate).toBe(1.5);
  } finally {
    await connection.query
      .deleteFrom('taxIndustryRates')
      .where('id', '=', `${first.id}-vat-2099-01-01`)
      .execute();
  }
});

test('a group keeps one rate for a kind of tax on a day: the API answers 409, the table refuses the same', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const name = `Nhóm thử ${Date.now()}`;
  const reply = await call(
    w.admin,
    '/documents/taxIndustryGroup/records',
    send({
      values: { name },
      lines: {
        rates: [
          { values: { kind: 'vat', rate: 2, effectiveFrom: '2026-01-01' } },
          { values: { kind: 'vat', rate: 3, effectiveFrom: '2026-01-01' } },
        ],
      },
    }),
  );
  expect([reply.status, reply.body.error]).toEqual([409, expect.objectContaining({ reason: 'SALES_TAX_RATE_DUPLICATE' })]);
  const id = await create(w.admin, 'taxIndustryGroup', { name }, {
    lines: {
      rates: [
        { values: { kind: 'vat', rate: 2, effectiveFrom: '2026-01-01' } },
        { values: { kind: 'pit', rate: 5, effectiveFrom: '2026-01-01' } },
      ],
    },
  });
  const connection = connectionOf(app);
  await expect(
    connection.query
      .insertInto('taxIndustryRates')
      .values({ id: `${id}-twice`, documentId: id, kind: 'vat', rate: 4, effectiveFrom: '2026-01-01' })
      .execute(),
  ).rejects.toThrow();
  // Code and name are unique: the same name again is 409.
  const again = await call(w.admin, '/documents/taxIndustryGroup/records', send({ values: { name } }));
  expect(again.status).toBe(409);
  expect(again.body.error?.reason).toBe('NAME_TAKEN');
});

const head = async (app: Parameters<typeof connectionOf>[0]) =>
  connectionOf(app)
    .query.selectFrom('businessLocations')
    .select(['id', 'code', 'name', 'address'])
    .where('isHead', '=', true)
    .execute<{ id: string; code: string; name: string; address: string | null }>();

test('exactly one head office: marking another moves the mark; unmarking, turning off and deleting the only one are 409', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const heads = await head(app);
  expect(heads).toHaveLength(1);
  const mine = heads[0]!.id;
  const side = await create(w.admin, 'businessLocation', {
    name: `Cửa hàng ${Date.now()}`,
    // The code on the e-invoice is free text: no format is held to.
    tcEinvoiceCode: 'ab 12/xyz-9',
    openedOn: '2026-01-01',
  });
  // Marking another place moves the mark: the old head loses it in the same write, so there is still exactly one.
  const patchHead = (id: string) =>
    call(w.admin, `/documents/businessLocation/records/${id}`, send({ values: { isHead: true } }, 'PATCH'));
  const moved = await patchHead(side);
  expect(moved.status).toBeLessThan(300);
  expect((await head(app)).map((row) => row.id)).toEqual([side]);
  const second = await call(
    w.admin,
    '/documents/businessLocation/records',
    send({ values: { name: `Trụ sở hai ${Date.now()}`, isHead: true } }),
  );
  expect(second.status).toBe(201);
  expect((await head(app)).map((row) => row.id)).toEqual([second.body.data!.id]);
  expect((await patchHead(mine)).status).toBeLessThan(300);
  expect((await head(app)).map((row) => row.id)).toEqual([mine]);
  const unmark = await call(
    w.admin,
    `/documents/businessLocation/records/${mine}`,
    send({ values: { isHead: false } }, 'PATCH'),
  );
  expect(unmark.status).toBe(409);
  const off = await call(w.admin, `/documents/businessLocation/records/${mine}/active`, send({ active: false }, 'PUT'));
  expect(off.status).toBe(409);
  expect(off.body.error?.reason).toBe('SALES_LOCATION_ONE_HEAD');
  const gone = await call(w.admin, `/documents/businessLocation/records/${mine}`, send(undefined, 'DELETE'));
  expect(gone.status).toBe(409);
  expect(gone.body.error?.reason).toBe('SALES_LOCATION_ONE_HEAD');
  expect(await head(app)).toHaveLength(1);
  // A place that is not the head can be turned off and deleted.
  expect((await call(w.admin, `/documents/businessLocation/records/${side}/active`, send({ active: false }, 'PUT'))).status).toBe(204);
  expect((await call(w.admin, `/documents/businessLocation/records/${side}`, send(undefined, 'DELETE'))).status).toBe(204);
  // A closing day before the opening day is refused.
  const backwards = await call(
    w.admin,
    '/documents/businessLocation/records',
    send({ values: { name: `Ngược ${Date.now()}`, openedOn: '2026-05-01', closedOn: '2026-04-01' } }),
  );
  expect(backwards.status).toBe(400);
  // The database refuses a second head even when the service is skipped.
  await expect(
    connectionOf(app)
      .query.insertInto('businessLocations')
      .values({
        id: 'second-head',
        code: 'TS2',
        name: 'Trụ sở thứ hai',
        active: true,
        isHead: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .execute(),
  ).rejects.toThrow();
});

test('the two catalogs need a signed-in user with the right: 401 anonymous, 403 without a role', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  for (const type of ['taxIndustryGroup', 'businessLocation']) {
    expect((await anonymous(testApp, `/documents/${type}/records`)).status).toBe(401);
    expect((await call(w.stranger, `/documents/${type}/records`)).status).toBe(403);
    expect(
      (await call(w.stranger, `/documents/${type}/records`, send({ values: { name: 'x' } }))).status,
    ).toBe(403);
    expect((await call(w.admin, `/documents/${type}/records`)).status).toBe(200);
  }
});

const reasonOf = async (work: Promise<unknown>): Promise<string | null> => {
  try {
    await work;
    return null;
  } catch (error) {
    return (error as { reason?: string }).reason ?? 'other';
  }
};

test('an invoice takes the head office and the item\'s group; a closed location and a plain line without group are refused', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const [mine] = await head(app);
  const g2 = await connection.query
    .selectFrom('taxIndustryGroups')
    .select(['id'])
    .where('code', '=', 'G2')
    .executeTakeFirstOrThrow<{ id: string }>();
  await connection.query.updateTable('items').set({ taxIndustryGroup: g2.id }).where('id', '=', w.item).execute();
  try {
    const header: Record<string, unknown> = { postingDate: '2026-03-10' };
    const rows: Record<string, unknown>[] = [{ itemCode: w.item }, { itemCode: w.item, taxIndustryGroup: 'own' }];
    expect(await fillTaxAndLocation(connection, header, rows)).toEqual({ businessLocation: mine!.id });
    expect(header.businessLocation).toBe(mine!.id);
    expect(rows.map((row) => row.taxIndustryGroup)).toEqual([g2.id, 'own']);
    // The item's group is a default: a line that has its own keeps it.
    // A location is used between its opening and its closing day.
    const place = await create(w.admin, 'businessLocation', {
      name: `Kho thử ${Date.now()}`,
      openedOn: '2026-02-01',
      closedOn: '2026-04-30',
    });
    const at = (postingDate: string) => ({ postingDate, businessLocation: place });
    expect(await reasonOf(checkTaxAndLocation(connection, at('2026-01-31'), rows))).toBe('SALES_LOCATION_CLOSED');
    expect(await reasonOf(checkTaxAndLocation(connection, at('2026-05-01'), rows))).toBe('SALES_LOCATION_CLOSED');
    expect(await reasonOf(checkTaxAndLocation(connection, at('2026-02-01'), rows))).toBeNull();
    expect(await reasonOf(checkTaxAndLocation(connection, at('2026-04-30'), rows))).toBeNull();
    // A plain invoice needs the group on every line; a VAT invoice and a return do not.
    const bare = [{ itemCode: w.item }, { itemCode: w.item, taxIndustryGroup: g2.id }];
    expect(await reasonOf(checkTaxAndLocation(connection, { taxMode: 'plain' }, bare))).toBe('SALES_TAX_GROUP_REQUIRED');
    expect(await reasonOf(checkTaxAndLocation(connection, { taxMode: 'plain' }, [bare[1]!]))).toBeNull();
    expect(await reasonOf(checkTaxAndLocation(connection, { taxMode: 'vat' }, bare))).toBeNull();
    expect(await reasonOf(checkTaxAndLocation(connection, { taxMode: 'plain', isReturn: true }, bare))).toBeNull();
  } finally {
    await connection.query.updateTable('items').set({ taxIndustryGroup: null }).where('id', '=', w.item).execute();
  }
});
