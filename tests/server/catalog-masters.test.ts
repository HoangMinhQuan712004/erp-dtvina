// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import { groupSameItems, plainText } from '../../server/print/invoice-print.js';
import { renderTerms, termsTemplateProblem } from '../../server/accounting/terms.js';

import {
  TODAY,
  call,
  connectionOf,
  create,
  rowOf,
  saveRate,
  send,
  test,
  world,
} from './accounting-fx-world.js';

/**
 * The masters ERPNext and Frappe give the other catalogs to name (the owner's order of 2026-12-01, "Bám theo erpnext á"): Language,
 * Country, Letter Head, Terms and Conditions, and the print fields of the two invoices. Sources: `language.py`, `country.py`,
 * `letter_head.py`, `terms_and_conditions.py`, `accounts_controller.py:set_missing_terms`, `get_terms_and_conditions`.
 */

/** Letters only: a language code has no digit. */
const letters = (): string =>
  randomUUID()
    .replace(/[^a-f]/gu, '')
    .slice(0, 6)
    .padEnd(4, 'x');

const failure = async (
  admin: Parameters<typeof call>[0],
  type: string,
  values: Record<string, unknown>,
) => {
  const reply = await call(admin, `/documents/${type}/records`, send({ values }));
  return {
    status: reply.status,
    reason: reply.body.error?.reason,
    field: reply.body.error?.fieldViolations?.[0]?.field,
  };
};

test('a language is named by its code, which is letters, hyphens and underscores (language.py)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const code = `zq-${letters()}`;
  const id = await create(w.admin, 'language', { name: code, languageName: 'Ngôn ngữ thử' });
  expect((await rowOf(app, 'languages', id)).code).toBe(code);
  expect(await failure(w.admin, 'language', { name: 'vi2', languageName: 'x' })).toMatchObject({
    reason: 'ACCOUNTING_LANGUAGE_CODE',
    field: 'name',
  });
  expect(await failure(w.admin, 'language', { name: code, languageName: 'x' })).toMatchObject({
    reason: 'NAME_TAKEN',
  });
});

test('a country keeps an ISO 3166 code in capitals and refuses a code that is none (country.py)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const name = `Xứ thử ${letters()}`;
  const id = await create(w.admin, 'country', { name, countryCode: 'ax' });
  expect((await rowOf(app, 'countries', id)).countryCode).toBe('AX');
  expect(await failure(w.admin, 'country', { name: `${name} 2`, countryCode: 'ZZ' })).toMatchObject({
    reason: 'ACCOUNTING_COUNTRY_CODE',
    field: 'countryCode',
  });
});

test('a letter head is the default of its kind; a disabled one cannot be (letter_head.py)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const one = await create(w.admin, 'letterHead', {
    name: `Đầu thư ${letters()}`,
    source: 'html',
    footerSource: 'html',
    content: '<b>Công ty</b>',
    isDefault: true,
  });
  const two = await create(w.admin, 'letterHead', {
    name: `Đầu thư ${letters()}`,
    source: 'html',
    footerSource: 'html',
    content: '<i>Khác</i>',
    isDefault: true,
  });
  // Making the second the default takes the mark off the first.
  expect((await rowOf(app, 'letterHeads', one)).isDefault).toBeFalsy();
  expect((await rowOf(app, 'letterHeads', two)).isDefault).toBeTruthy();
  // The default cannot be turned off.
  const off = await call(w.admin, `/documents/letterHead/records/${two}/active`, send({ active: false }, 'PUT'));
  expect(off.status).toBeGreaterThanOrEqual(400);
  expect((await rowOf(app, 'letterHeads', two)).active).toBeTruthy();
});

test('terms and conditions: a template the app can fill, in use for selling or buying (terms_and_conditions.py)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  expect(
    await failure(w.admin, 'termsAndConditions', {
      name: `Điều khoản ${letters()}`,
      terms: '{% if x %}a{% endif %}',
    }),
  ).toMatchObject({ reason: 'ACCOUNTING_TERMS_TEMPLATE', field: 'terms' });
  expect(
    await failure(w.admin, 'termsAndConditions', {
      name: `Điều khoản ${letters()}`,
      terms: 'Thanh toán',
      selling: false,
      buying: false,
    }),
  ).toMatchObject({ reason: 'ACCOUNTING_TERMS_NO_MODULE' });
});

test('an invoice takes the terms, the letter head and the language, and refuses terms that do not apply', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await saveRate(w, TODAY, 25000);
  const mark = letters();
  const buyingOnly = await create(w.admin, 'termsAndConditions', {
    name: `Chỉ mua ${mark}`,
    terms: 'Chỉ cho mua hàng',
    selling: false,
    buying: true,
  });
  const selling = await create(w.admin, 'termsAndConditions', {
    name: `Bán ${mark}`,
    terms: 'Khách {{ customer_name }} trả trong 30 ngày.',
    selling: true,
    buying: false,
  });
  const language = await create(w.admin, 'language', { name: `qq-${mark}`, languageName: 'Thử' });
  await call(w.admin, `/documents/customer/records/${w.customer}`, send({ values: { language } }, 'PATCH'));
  const lines = { items: [{ values: { itemCode: w.item, qty: 2, rate: 5 } }] };
  const base = { postingDate: TODAY, customer: w.customer, currency: 'USD', debitTo: w.receivable };

  // Terms of buying only do not apply to a sale (selling_controller `validate_terms_and_conditions`).
  const refused = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({ values: { ...base, tcName: buyingOnly }, lines }),
  );
  expect(refused.body.error?.reason).toBe('ACCOUNTING_TERMS_NOT_APPLICABLE');

  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({ values: { ...base, tcName: selling }, lines }),
  );
  expect(made.status).toBe(201);
  const row = await rowOf(app, 'salesInvoices', made.body.data!.id);
  // `get_terms_and_conditions`: the template filled with the invoice, the customer's language carried over.
  expect(row.terms).toBe('Khách Khách USD trả trong 30 ngày.');
  expect(row.language).toBe(language);

  // The company's default letter head is the new invoice's letter head (`default_letter_head`).
  const head = await create(w.admin, 'letterHead', {
    name: `Mặc định ${mark}`,
    source: 'html',
    footerSource: 'html',
    content: 'Đầu thư công ty',
  });
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ defaultLetterHead: head })
    .where('id', '=', 'main')
    .execute();
  const next = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({ values: base, lines }),
  );
  expect(next.status).toBe(201);
  expect((await rowOf(app, 'salesInvoices', next.body.data!.id)).letterHead).toBe(head);
});

test('a bank account is named "account name - bank" (bank_account.py:53)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const mark = letters();
  const bank = await create(w.admin, 'bank', { name: `NH ${mark}` });
  const account = await create(w.admin, 'bankAccount', {
    name: `Tài khoản ${mark}`,
    bank,
    bankAccountNo: '0011223344',
    isCompanyAccount: false,
    partyType: 'customer',
    party: w.customer,
  });
  expect((await rowOf(app, 'bankAccounts', account)).code).toBe(`Tài khoản ${mark} - NH ${mark}`);
});

test('the terms template: only {{ field }} places, filled from the document and left as written when unknown', () => {
  expect(termsTemplateProblem('Khách {{ customer_name }}')).toBeUndefined();
  expect(termsTemplateProblem('{% if a %}')).toMatch(/statements/u);
  expect(termsTemplateProblem('{{ a.b }}')).toMatch(/not a field name/u);
  expect(termsTemplateProblem('{{ a')).toMatch(/not closed/u);
  expect(renderTerms('{{ customer_name }} / {{ ghost }}', { customerName: 'An' })).toBe('An / {{ ghost }}');
});

test('group same items: the rows of one item become one, quantity and amount added, the rate made from them (accounts_controller.py:1490)', () => {
  const rows = [
    { itemCode: 'a', qty: '2', amount: '20', rate: '10' },
    { itemCode: 'b', qty: '1', amount: '7', rate: '7' },
    { itemCode: 'a', qty: '1', amount: '12', rate: '12' },
  ];
  expect(groupSameItems(rows)).toEqual([
    { itemCode: 'a', qty: '3', amount: '32', rate: '10.666666667' },
    { itemCode: 'b', qty: '1', amount: '7', rate: '7' },
  ]);
  expect(groupSameItems([{ itemCode: 'a', qty: '0', amount: '0', rate: '0' }])[0]?.rate).toBe('0');
});

test('the letter head HTML is printed as its words, one line to each block', () => {
  expect(plainText('<div><b>Công ty</b> A&amp;B</div><p>12 Nguyễn Huệ<br>Quận 1</p><style>x{}</style>')).toBe(
    'Công ty A&B\n12 Nguyễn Huệ\nQuận 1',
  );
});
