// @vitest-environment node
import { expect } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  knexOf,
  reasonOf,
  test,
  world,
  type World,
} from './accounting-b12-world.js';

/**
 * B12, the tax part (gd2-so-ky-chieu.md 4.1 to 4.3): the tax category, the tax rule that picks a taxes and charges template, the
 * `taxCategory` column on the parties and the invoices, and `GET /accounting/taxTemplate`. The rules follow `get_tax_template`
 * and `tax_rule.validate` of ERPNext; each case clears the rules first so they do not meet.
 */
let counter = 0;
const mark = () => `[e2e] ${(counter += 1)}`;
const clearRules = async (app: Parameters<typeof knexOf>[0]) => {
  await (await knexOf(app))('tax_rules').del();
};
async function id(w: World, type: string, values: Record<string, unknown>) {
  const made = await create(w, type, { values });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
}
const salesTemplate = async (w: World, name = mark()) => {
  const made = await create(w, 'salesTaxesAndChargesTemplate', {
    values: { name },
    lines: {
      taxes: [
        {
          values: {
            chargeType: 'onNetTotal',
            accountHead: w.acc['21'],
            rate: 10,
            description: 'VAT',
          },
        },
      ],
    },
  });
  expect(made.status).toBe(201);
  return made.body.data.id as string;
};
const rule = (w: World, values: Record<string, unknown>) =>
  create(w, 'taxRule', { values: { taxType: 'sales', ...values } });
const pick = async (
  w: World,
  party: string,
  extra = '',
  partyType = 'customer',
) => {
  const reply = await call(
    w.admin,
    `/accounting/taxTemplate?partyType=${partyType}&party=${party}${extra}`,
  );
  expect(reply.status).toBe(200);
  return reply.body.data as {
    taxesAndCharges: string | null;
    taxCategory: string | null;
    rule: string | null;
    keysMatched: number;
  };
};
/** A group of our own that may hold others (the seeded root of a fresh database is not always a group). */
const groupRoot = async (w: World): Promise<string> =>
  id(w, 'customerGroup', { name: mark(), isGroup: true });

test('a tax category has a name of its own', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const name = mark();
  await id(w, 'taxCategory', { name });
  const again = await create(w, 'taxCategory', { values: { name } });
  expect(reasonOf(again)).toBe('ACCOUNTING_TAX_CATEGORY_NAME_TAKEN');
});

test('the rule that matches the most keys wins, then the priority, then the older rule', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await clearRules(app);
  const customer = await id(w, 'customer', { name: mark() });
  const other = await id(w, 'customer', { name: mark() });
  const plain = await salesTemplate(w);
  const named = await salesTemplate(w);
  const lowRule = await rule(w, { salesTaxTemplate: plain });
  expect(lowRule.status).toBe(201);
  // No rule names the customer: the rule with no keys serves everybody.
  expect(await pick(w, customer)).toMatchObject({
    taxesAndCharges: plain,
    keysMatched: 0,
  });
  const byCustomer = await rule(w, { salesTaxTemplate: named, customer });
  expect(byCustomer.status).toBe(201);
  expect(await pick(w, customer)).toMatchObject({
    taxesAndCharges: named,
    rule: byCustomer.body.data.id,
    keysMatched: 1,
  });
  // The other customer still gets the rule with no keys.
  expect(await pick(w, other)).toMatchObject({ taxesAndCharges: plain });
  // Two rules with one key each: the higher priority wins (customer against customer group).
  const root = await groupRoot(w);
  const group = await id(w, 'customerGroup', {
    name: mark(),
    parentCustomerGroup: root,
    isGroup: true,
  });
  // A customer sits in a leaf group; the rule names the group above it, which is reached through the ancestors.
  const leaf = await id(w, 'customerGroup', {
    name: mark(),
    parentCustomerGroup: group,
  });
  const member = await id(w, 'customer', { name: mark(), customerGroup: leaf });
  const second = await salesTemplate(w);
  await rule(w, {
    salesTaxTemplate: second,
    customerGroup: group,
    priority: 5,
  });
  await rule(w, { salesTaxTemplate: named, customer: member, priority: 1 });
  expect((await pick(w, member)).taxesAndCharges).toBe(second);
  // Someone in another group is not reached by that rule.
  const elsewhere = await id(w, 'customerGroup', {
    name: mark(),
    parentCustomerGroup: root,
  });
  const outsider = await id(w, 'customer', {
    name: mark(),
    customerGroup: elsewhere,
  });
  expect((await pick(w, outsider)).taxesAndCharges).toBe(plain);
});

test('the tax category is compared exactly and the dates bound a rule', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await clearRules(app);
  const category = await id(w, 'taxCategory', { name: mark() });
  const customer = await id(w, 'customer', { name: mark() });
  const withCategory = await id(w, 'customer', {
    name: mark(),
    taxCategory: category,
  });
  const forCategory = await salesTemplate(w);
  const forNone = await salesTemplate(w);
  await rule(w, { salesTaxTemplate: forCategory, taxCategory: category });
  await rule(w, { salesTaxTemplate: forNone });
  // The customer's own category is the default; the voucher may replace it (even with none).
  expect(await pick(w, withCategory)).toMatchObject({
    taxesAndCharges: forCategory,
    taxCategory: category,
  });
  expect((await pick(w, customer)).taxesAndCharges).toBe(forNone);
  expect((await pick(w, withCategory, '&taxCategory=')).taxesAndCharges).toBe(
    forNone,
  );
  // Dates: without a date only a rule with no dates applies; with one, the date must be inside.
  await clearRules(app);
  const dated = await salesTemplate(w);
  await rule(w, {
    salesTaxTemplate: dated,
    fromDate: '2026-02-01',
    toDate: '2026-02-28',
  });
  expect((await pick(w, customer)).taxesAndCharges).toBeNull();
  expect(
    (await pick(w, customer, '&postingDate=2026-02-10')).taxesAndCharges,
  ).toBe(dated);
  expect(
    (await pick(w, customer, '&postingDate=2026-03-01')).taxesAndCharges,
  ).toBeNull();
});

test('a template that was turned off is not offered, and no second rule is tried', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await clearRules(app);
  const customer = await id(w, 'customer', { name: mark() });
  const off = await salesTemplate(w);
  const on = await salesTemplate(w);
  await rule(w, { salesTaxTemplate: on });
  await rule(w, { salesTaxTemplate: off, customer });
  await connectionOf(app)
    .query.updateTable('salesTaxesAndChargesTemplates')
    .set({ active: false })
    .where('id', '=', off)
    .execute();
  const result = await pick(w, customer);
  expect(result.taxesAndCharges).toBeNull();
  expect(result.rule).not.toBeNull();
});

test('purchase rules choose a template for a supplier', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await clearRules(app);
  const supplier = await id(w, 'supplier', { name: mark() });
  const made = await create(w, 'purchaseTaxesAndChargesTemplate', {
    values: { name: mark() },
    lines: {
      taxes: [
        {
          values: {
            category: 'total',
            addDeductTax: 'add',
            chargeType: 'onNetTotal',
            accountHead: w.acc['21'],
            rate: 5,
            description: 'VAT',
          },
        },
      ],
    },
  });
  expect(made.status).toBe(201);
  const bought = await create(w, 'taxRule', {
    values: {
      taxType: 'purchase',
      purchaseTaxTemplate: made.body.data.id,
      supplier,
    },
  });
  expect(bought.status).toBe(201);
  expect((await pick(w, supplier, '', 'supplier')).taxesAndCharges).toBe(
    made.body.data.id,
  );
  // A party that does not exist as its type is refused.
  const missing = await call(
    w.admin,
    `/accounting/taxTemplate?partyType=supplier&party=${supplier}x`,
  );
  expect(missing.status).toBe(400);
  expect(reasonOf(missing)).toBe('ACCOUNTING_TAX_PARTY_NOT_FOUND');
});

test('a rule needs its template, ordered dates, and does not repeat the conditions of another at the same priority', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await clearRules(app);
  const customer = await id(w, 'customer', { name: mark() });
  const template = await salesTemplate(w);
  expect(reasonOf(await rule(w, { customer }))).toBe(
    'ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED',
  );
  expect(
    reasonOf(
      await rule(w, {
        salesTaxTemplate: template,
        fromDate: '2026-03-01',
        toDate: '2026-02-01',
      }),
    ),
  ).toBe('ACCOUNTING_TAX_RULE_DATES');
  const first = await rule(w, { salesTaxTemplate: template, customer });
  expect(first.status).toBe(201);
  expect(
    reasonOf(await rule(w, { salesTaxTemplate: template, customer })),
  ).toBe('ACCOUNTING_TAX_RULE_CONFLICT');
  // A different priority is allowed.
  expect(
    (await rule(w, { salesTaxTemplate: template, customer, priority: 2 }))
      .status,
  ).toBe(201);
  // The rule's customer wins over its customer group, which is dropped as ERPNext does.
  const root = await groupRoot(w);
  const both = await rule(w, {
    salesTaxTemplate: template,
    customer,
    customerGroup: root,
    priority: 9,
  });
  expect(both.status).toBe(201);
  expect(both.body.data.customerGroup ?? null).toBeNull();
});

test('two templates cannot serve one tax category', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const category = await id(w, 'taxCategory', { name: mark() });
  const row = {
    chargeType: 'onNetTotal',
    accountHead: w.acc['21'],
    rate: 10,
    description: 'VAT',
  };
  const first = await create(w, 'salesTaxesAndChargesTemplate', {
    values: { name: mark(), taxCategory: category },
    lines: { taxes: [{ values: row }] },
  });
  expect(first.status).toBe(201);
  const second = await create(w, 'salesTaxesAndChargesTemplate', {
    values: { name: mark(), taxCategory: category },
    lines: { taxes: [{ values: row }] },
  });
  expect(reasonOf(second)).toBe('ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED');
  // A template turned off frees the category.
  await connectionOf(app)
    .query.updateTable('salesTaxesAndChargesTemplates')
    .set({ active: false })
    .where('id', '=', first.body.data.id)
    .execute();
  expect(
    (
      await create(w, 'salesTaxesAndChargesTemplate', {
        values: { name: mark(), taxCategory: category },
        lines: { taxes: [{ values: row }] },
      })
    ).status,
  ).toBe(201);
});

test('the tax category is a cell of the parties; the route needs a signed-in person who may make the voucher', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const category = await id(w, 'taxCategory', { name: mark() });
  const customer = await id(w, 'customer', {
    name: mark(),
    taxCategory: category,
  });
  const read = await call(w.admin, `/documents/customer/records/${customer}`);
  expect(read.body.data.taxCategory).toBe(category);
  const supplier = await id(w, 'supplier', {
    name: mark(),
    taxCategory: category,
  });
  expect(
    (await call(w.admin, `/documents/supplier/records/${supplier}`)).body.data
      .taxCategory,
  ).toBe(category);
  const url = `/accounting/taxTemplate?partyType=customer&party=${customer}`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  const denied = await call(w.stranger, url);
  expect(denied.status).toBe(403);
  expect(reasonOf(denied)).toBe('ACTION_DENIED');
});
