// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { expect } from 'vitest';

import { COMPANY_CATALOG_LINKS } from '../../server/accounting/company.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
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
  // The company's own default follows the mark (the Công ty page has no box for it any more), so documents print with it.
  const company = await connectionOf(app)
    .query.selectFrom('companies')
    .select(['defaultLetterHead'])
    .where('id', '=', 'main')
    .executeTakeFirst<{ defaultLetterHead: string | null }>();
  expect(company?.defaultLetterHead).toBe(two);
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

test('a terms template that says so gives its files to an invoice, once, and the object stays while a copy holds it (transaction_base.py:55-90)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await saveRate(w, TODAY, 25000);
  const mark = letters();
  const attach = async (type: string, id: string, name: string, text: string) => {
    const form = new FormData();
    form.append('file', new File([text], name, { type: 'text/plain' }));
    const reply = await w.admin.fetch(`/documents/${type}/records/${id}/attachments`, {
      method: 'POST',
      headers: { origin: 'http://localhost', 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
      body: form,
    });
    expect(reply.status).toBe(201);
  };
  const filesOf = (type: string, id: string) =>
    connectionOf(app)
      .query.selectFrom('recordAttachments')
      .selectAll()
      .where('type', '=', type)
      .where('recordId', '=', id)
      .execute<Record<string, unknown>>();
  const copying = await create(w.admin, 'termsAndConditions', {
    name: `Chép tệp ${mark}`,
    terms: 'Điều khoản có tệp',
    copyAttachmentsToTransaction: true,
  });
  const keeping = await create(w.admin, 'termsAndConditions', {
    name: `Không chép ${mark}`,
    terms: 'Điều khoản có tệp, không chép',
  });
  await attach('termsAndConditions', copying, 'dieu-khoan.txt', 'nội dung điều khoản');
  await attach('termsAndConditions', keeping, 'khong-chep.txt', 'không chép');
  const lines = { items: [{ values: { itemCode: w.item, qty: 1, rate: 5 } }] };
  const base = { postingDate: TODAY, customer: w.customer, currency: 'USD', debitTo: w.receivable };
  const made = async (values: Record<string, unknown>) => {
    const reply = await call(w.admin, '/documents/salesInvoice/records', send({ values: { ...base, ...values }, lines }));
    expect(reply.status).toBe(201);
    return reply.body.data!.id;
  };
  // Saved with the template that copies: the invoice holds the same file, naming the same stored object.
  const invoice = await made({ tcName: copying });
  const [source] = await filesOf('termsAndConditions', copying);
  const copied = await filesOf('salesInvoice', invoice);
  expect(copied).toHaveLength(1);
  expect(copied[0]).toMatchObject({ filename: 'dieu-khoan.txt', key: source!.key, disk: source!.disk });
  expect(copied[0]!.id).not.toBe(source!.id);
  // A template that does not say so gives nothing; so does an invoice with no template.
  expect(await filesOf('salesInvoice', await made({ tcName: keeping }))).toHaveLength(0);
  expect(await filesOf('salesInvoice', await made({}))).toHaveLength(0);
  // Saving the invoice again with the same template copies nothing more (`has_value_changed`), and the file is not copied twice.
  const again = await call(w.admin, `/documents/salesInvoice/records/${invoice}`, send({ values: { tcName: copying } }, 'PATCH'));
  expect(again.status).toBe(200);
  expect(await filesOf('salesInvoice', invoice)).toHaveLength(1);
  // Changing to the template that does not copy leaves what is there; changing back finds the file already held.
  expect((await call(w.admin, `/documents/salesInvoice/records/${invoice}`, send({ values: { tcName: keeping } }, 'PATCH'))).status).toBe(200);
  expect((await call(w.admin, `/documents/salesInvoice/records/${invoice}`, send({ values: { tcName: copying } }, 'PATCH'))).status).toBe(200);
  expect(await filesOf('salesInvoice', invoice)).toHaveLength(1);
  // A draft that had another template takes the file when the template changes to the one that copies.
  const other = await made({ tcName: keeping });
  expect((await call(w.admin, `/documents/salesInvoice/records/${other}`, send({ values: { tcName: copying } }, 'PATCH'))).status).toBe(200);
  expect(await filesOf('salesInvoice', other)).toHaveLength(1);
  // Removing the copy keeps the stored object while the template's file names it.
  const listed = await filesOf('salesInvoice', other);
  const removed = await w.admin.fetch(`/documents/salesInvoice/records/${other}/attachments/${listed[0]!.id as string}`, {
    method: 'DELETE',
    headers: { origin: 'http://localhost', 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
  });
  expect(removed.status).toBeLessThan(300);
  expect(await filesOf('salesInvoice', other)).toHaveLength(0);
  const content = await w.admin.fetch(
    `/documents/termsAndConditions/records/${copying}/attachments/${source!.id}/content`,
  );
  expect(content.status).toBe(200);
  expect(await content.text()).toBe('nội dung điều khoản');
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

test('a catalog record the company names cannot be deleted, as Frappe refuses any linked record (delete_doc.py check_if_doc_is_linked)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const mark = letters();
  const head = await create(w.admin, 'letterHead', { name: `Dùng ${mark}`, source: 'html', footerSource: 'html', content: 'x' });
  const companies = () => connectionOf(app).query.updateTable('companies').where('id', '=', 'main');
  await companies().set({ defaultLetterHeadReport: head }).execute();
  const refused = await w.admin.fetch(`/documents/letterHead/records/${head}`, {
    method: 'DELETE',
    headers: { origin: 'http://localhost', 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
  });
  expect(refused.status).toBe(409);
  const body = (await refused.json()) as { error?: { reason?: string; metadata?: { usages?: unknown[] } } };
  expect(body.error?.reason).toBe('RECORD_IN_USE');
  expect(body.error?.metadata?.usages).toEqual([
    { type: 'company', title: 'catalogs.types.company', line: null, field: 'defaultLetterHeadReport', count: 1 },
  ]);
  await companies().set({ defaultLetterHeadReport: null }).execute();
  const removed = await w.admin.fetch(`/documents/letterHead/records/${head}`, {
    method: 'DELETE',
    headers: { origin: 'http://localhost', 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
  });
  expect(removed.status).toBeLessThan(300);
});

test('every declared link to a catalog is in the deletion check, in a document type or declared for the company', async ({ app }) => {
  const registry = app.container.resolve(documentRegistryToken);
  const catalogs = registry.list().filter((type) => type.kind === 'catalog');
  const byCollection = new Map(catalogs.map((type) => [type.collection, type]));
  const covered = new Set<string>();
  for (const type of catalogs) {
    for (const reference of registry.referencesTo(type.key)) covered.add(`${reference.collection}.${reference.field}`);
    for (const link of registry.externalLinksTo(type.key)) covered.add(`${link.collection}.${link.field}`);
  }
  // Every belongsTo a collection declares to a catalog's table (the Collection Builder's record of a link).
  const root = path.resolve(import.meta.dirname, '../../database/main/collections');
  const missing: string[] = [];
  for (const name of readdirSync(root)) {
    const file = path.join(root, name, 'collection.json');
    if (!existsSync(file)) continue;
    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object') return;
      const found = node as { type?: string; target?: string; foreignKey?: string };
      if (found.type === 'belongsTo' && found.target && found.foreignKey && byCollection.has(found.target))
        if (!covered.has(`${name}.${found.foreignKey}`)) missing.push(`${name}.${found.foreignKey} -> ${found.target}`);
      for (const value of Object.values(node)) walk(value);
    };
    walk(JSON.parse(readFileSync(file, 'utf8')));
  }
  expect(missing).toEqual([]);
  // Each declared column exists in its table.
  for (const link of registry.allExternalLinks()) {
    const text = readFileSync(path.join(root, link.collection, 'collection.json'), 'utf8');
    expect(text, `${link.collection}.${link.field}`).toContain(`"name": "${link.field}"`);
  }
  // The company's links are declared once, from the same list its save validates.
  for (const [field, , catalog] of COMPANY_CATALOG_LINKS)
    expect(registry.externalLinksTo(catalog).some((link) => link.collection === 'companies' && link.field === field)).toBe(true);
});

test('a link to a language is named by its language name (language.json title_field, show_title_field_in_link)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const code = `qq-${letters()}`;
  const language = await create(w.admin, 'language', { name: code, languageName: 'Tiếng thử' });
  const patched = await call(w.admin, `/documents/customer/records/${w.customer}`, send({ values: { language } }, 'PATCH'));
  expect(patched.status).toBe(200);
  const one = await call(w.admin, `/documents/customer/records/${w.customer}`);
  const refs = (one.body as { meta?: { refs?: { catalogs?: Record<string, Record<string, { code: string; name: string }>> } } }).meta?.refs;
  expect(refs?.catalogs?.language?.[language]).toMatchObject({ code, name: 'Tiếng thử' });
  const options = await call(w.admin, `/documents/customer/options/language?ids=${encodeURIComponent(language)}`);
  expect((options.body as { data?: { id: string; name: string }[] }).data?.find((item) => item.id === language)?.name).toBe('Tiếng thử');
});

test('the language of a dunning and of its letter texts are links to Language, so a language they name is not deleted (dunning.json, dunning_letter_text.json)', async ({ app }) => {
  const registry = app.container.resolve(documentRegistryToken);
  const named = new Set(registry.referencesTo('language').map((reference) => `${reference.collection}.${reference.field}`));
  expect(named.has('dunningLetterTexts.language')).toBe(true);
  expect(named.has('dunnings.language')).toBe(true);
});
