// @vitest-environment node
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { call, send, test, world } from './accounting-b13-world.js';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// company.json: the details of the company are kept, `reporting_currency` follows the currency (company.py:732), and a bad value is refused.
test('the company keeps its country, contact, registration, description and logo; the reporting currency is its currency', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const saved = await call(
    w.admin,
    '/accounting/company',
    send(
      {
        country: 'VN',
        dateOfEstablishment: '2015-03-02',
        phoneNo: '028 3822 0000',
        email: 'ketoan@example.test',
        website: 'www.example.test',
        registrationDetails: 'GPKD 0312345678, cấp 02/03/2015',
        companyDescription: '[e2e] mô tả',
        companyLogo: PIXEL,
        reportingCurrency: 'USD',
      },
      'PUT',
    ),
  );
  // The route is strict: the reporting currency is not a field a person writes.
  expect(saved.status).toBe(400);
  const ok = await call(
    w.admin,
    '/accounting/company',
    send(
      {
        // company.json `country` links the Country catalog: it takes the id of the record the seed gives Vietnam.
        country: 'country-vn',
        dateOfEstablishment: '2015-03-02',
        phoneNo: '028 3822 0000',
        email: 'ketoan@example.test',
        website: 'www.example.test',
        registrationDetails: 'GPKD 0312345678, cấp 02/03/2015',
        companyDescription: '[e2e] mô tả',
        companyLogo: PIXEL,
      },
      'PUT',
    ),
  );
  expect(ok.status).toBe(200);
  const read = await call(w.admin, '/accounting/company');
  expect(read.body.data).toMatchObject({
    country: 'country-vn',
    dateOfEstablishment: '2015-03-02',
    phoneNo: '028 3822 0000',
    email: 'ketoan@example.test',
    website: 'www.example.test',
    companyDescription: '[e2e] mô tả',
    companyLogo: PIXEL,
    reportingCurrency: read.body.data.defaultCurrency,
  });
  for (const bad of [
    { email: 'not-an-email' },
    { country: 'Viet' },
    { companyLogo: 'http://example.test/x.png' },
  ]) {
    const refused = await call(
      w.admin,
      '/accounting/company',
      send(bad, 'PUT'),
    );
    expect(refused.status).toBe(400);
  }
  // Clearing sends null and the fields go back to empty.
  const cleared = await call(
    w.admin,
    '/accounting/company',
    send({ phoneNo: null, email: null, companyLogo: null }, 'PUT'),
  );
  expect(cleared.status).toBe(200);
  const after = await call(w.admin, '/accounting/company');
  expect(after.body.data.phoneNo).toBeNull();
  expect(after.body.data.companyLogo).toBeNull();
});

// A Vietnamese tax code has 10 digits, or 13 with the branch number; a refusal says how many digits it had, and a value that was
// already saved is not refused again while something else is saved.
test('the tax code is refused unless it has 10 or 13 digits', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const refused = await call(w.admin, '/accounting/company', send({ taxId: '010987654' }, 'PUT'));
  expect(refused.status).toBe(400);
  expect(refused.body.error).toMatchObject({
    reason: 'ACCOUNTING_COMPANY_TAX_ID_LENGTH',
    metadata: { digits: 9 },
  });
  for (const good of ['0109876543', '0109876543-001']) {
    const saved = await call(w.admin, '/accounting/company', send({ taxId: good }, 'PUT'));
    expect(saved.status).toBe(200);
  }
});

// The brand colour is stored as lower case #rrggbb, a bad code is refused, empty clears it, and the save is audited.
test('the company keeps a brand colour, refuses a bad code and audits the change', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const saved = await call(
    w.admin,
    '/accounting/company',
    send({ brandColor: '#6D28D9' }, 'PUT'),
  );
  expect(saved.status).toBe(200);
  const read = await call(w.admin, '/accounting/company');
  expect(read.body.data.brandColor).toBe('#6d28d9');
  for (const bad of ['purple', '#fff', '#12345g', '6d28d9 ']) {
    const refused = await call(
      w.admin,
      '/accounting/company',
      send({ brandColor: bad }, 'PUT'),
    );
    expect(refused.status).toBe(400);
  }
  const rows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom('auditEvents')
    .selectAll()
    .where('action', '=', 'accounting.companyUpdate')
    .execute<Record<string, unknown>>();
  expect(JSON.stringify(rows)).toContain('brandColor');
  const cleared = await call(
    w.admin,
    '/accounting/company',
    send({ brandColor: '' }, 'PUT'),
  );
  expect(cleared.status).toBe(200);
  expect(
    (await call(w.admin, '/accounting/company')).body.data.brandColor,
  ).toBeNull();
});
