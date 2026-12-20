// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterAll, expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  rowOf,
  send,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { startFakeSmtp } from './fake-smtp.js';
import {
  approve,
  books,
  buildWorld,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * Bán hàng dot 1, "Gửi khách" (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 10): a quotation goes to the customer
 * through the real mail path; a mail server of this test process (`fake-smtp.ts`) receives what the SMTP transport sends, nothing
 * leaves the machine.
 */
const smtp = await startFakeSmtp();
afterAll(() => smtp.close());

const shared = {
  app: { publicOrigin: 'http://localhost' },
  auth: { secret: 'test-auth-secret-at-least-32-characters' },
};
const mailing = createAppTest({
  createServer: createStandaloneServer,
  config: {
    ...shared,
    mailers: {
      default: 'synthetic',
      synthetic: {
        provider: 'smtp',
        host: '127.0.0.1',
        port: smtp.port,
        from: 'erp@example.test',
      },
    },
    notification: {
      retry: { maxAttempts: 3, intervalMs: 300 },
      channels: {
        inbox: { type: 'in-app' },
        mail: { type: 'email', mailer: 'synthetic' },
      },
    },
  },
});
/** No email channel at all. */
const bare = createAppTest({
  createServer: createStandaloneServer,
  config: shared,
});

const arrived = (count: number) =>
  vi.waitFor(() => expect(smtp.mails.length).toBeGreaterThanOrEqual(count), {
    timeout: 60_000,
    interval: 200,
  });

const newItem = (w: World) =>
  create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });

const quotationOf = async (
  w: World,
  customer: string,
  item: string,
  values: Row = {},
): Promise<string> =>
  create(
    w.admin,
    'quotation',
    { customer, transactionDate: today, ...values },
    { lines: { items: [{ values: { itemCode: item, qty: 3, rate: 50_000 } }], taxes: [] } },
  );

const post = (session: Session, id: string, body: unknown, key = `${Date.now()}.${randomUUID()}`) => {
  const init = send(body);
  return call(session, `/sales/quotations/${id}/send`, {
    ...init,
    headers: { ...(init.headers as object), 'Idempotency-Key': key },
  });
};

const member = async (w: World, testApp: Parameters<typeof signIn>[0]): Promise<Session> => {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  expect(
    (
      await call(
        w.admin,
        '/users',
        send({ name: `u${tag}`, username: `u${tag}`, email: `u${tag}@example.test`, password }),
      )
    ).status,
  ).toBe(201);
  return signIn(testApp, { username: `u${tag}`, password });
};

/** The administrator's email, which the Reply-To carries. */
const SELLER = 'nguoi.ban@example.test';
async function sellerGetsAnEmail(app: Parameters<typeof connectionOf>[0]): Promise<void> {
  await connectionOf(app).query.updateTable('user').set({ email: SELLER }).where('kind', '=', 'person').execute();
}

/* eslint-disable vitest/no-standalone-expect -- `mailing` is `test` with a mail server set up; the rule does not know it. */
mailing(
  'a quotation goes to the customer once, with its PDF and the seller as Reply-To',
  async ({ app, testApp }) => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    await sellerGetsAnEmail(app);
    const customer = await create(w.admin, 'customer', {
      name: `Khách ${randomUUID().slice(0, 6)}`,
      email: 'khach@example.test',
      contactName: 'Chị Lan',
    });
    const item = await newItem(w);
    const draft = await quotationOf(w, customer, item, { terms: 'Giao hàng trong 7 ngày' });

    // A draft is not sent: the box says why, the file is refused too.
    expect((await post(w.admin, draft, { to: ['khach@example.test'] })).body.error?.reason).toBe(
      'SALES_QUOTATION_NOT_OPEN',
    );
    await approve(w, 'quotation', draft);

    const view = (await call(w.admin, `/sales/quotations/${draft}/mail`)).body.data as unknown as Row;
    expect(view).toMatchObject({
      customerEmail: 'khach@example.test',
      contact: 'Chị Lan',
      mail: null,
      replyTo: SELLER,
      send: { enabled: true },
    });
    expect(String(view.subject)).toContain('BG-');

    // Every address is checked before anything leaves.
    const before = smtp.mails.length;
    expect((await post(w.admin, draft, { to: ['khach@example.test', 'not-an-address'] })).body.error?.reason).toBe(
      'SALES_QUOTATION_NO_EMAIL',
    );
    expect(smtp.mails.length).toBe(before);

    const key = `${Date.now()}.${randomUUID()}`;
    const done = await post(
      w.admin,
      draft,
      { to: ['khach@example.test'], subject: 'Báo giá đợt này', message: 'Nội dung sửa tay' },
      key,
    );
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ sent: ['khach@example.test'], already: [] });
    await arrived(before + 1);
    const mail = smtp.mails[before]!;
    expect(mail.to).toContain('khach@example.test');
    expect(mail.replyTo).toContain(SELLER);
    // `fake-smtp.ts` splits the long encoded subject at a letter: spaces are not compared.
    expect(mail.subject.replace(/\s/gu, '')).toBe('Báogiáđợtnày');
    expect(mail.text).toContain('Nội dung sửa tay');
    expect(mail.attachments).toHaveLength(1);
    expect(mail.attachments[0]).toMatchObject({ contentType: 'application/pdf' });
    expect(mail.attachments[0]!.filename).toMatch(/^BG-.*\.pdf$/u);
    const words = execFileSync('pdftotext', ['-layout', '-', '-'], { input: mail.attachments[0]!.content }).toString();
    expect(words).toMatch(/BÁO GIÁ|QUOTATION/u);
    expect(words).toContain('Giao hàng trong 7 ngày');

    // The same request again (a double click, a retry) sends nothing more; a new key is a new, wanted send.
    const again = await post(w.admin, draft, { to: ['khach@example.test'] }, key);
    expect(again.body.data).toMatchObject({ sent: [], already: ['khach@example.test'] });
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(smtp.mails.length).toBe(before + 1);

    // The trail says to whom.
    const trail = await connectionOf(app)
      .query.selectFrom('auditEvents')
      .selectAll()
      .where('objectId', '=', draft)
      .execute<Row>();
    expect(JSON.stringify(trail)).toContain('khach@example.test');
    // One action of its own (read "đã gửi báo giá cho …"), never a field changed from nothing.
    const sentRows = trail.filter((row) => row.action === 'record.emailSent');
    expect(sentRows.length).toBe(1);
    expect(JSON.stringify(sentRows[0])).not.toContain('emailSentTo');

    // Lost and expired quotations are not sent.
    const lost = await quotationOf(w, customer, item);
    await approve(w, 'quotation', lost);
    expect((await call(w.admin, `/sales/quotations/${lost}/markLost`, send({ reasons: ['other'] }))).status).toBe(200);
    expect((await post(w.admin, lost, { to: ['khach@example.test'] })).body.error?.reason).toBe(
      'SALES_QUOTATION_LOST',
    );
    const expired = await quotationOf(w, customer, item);
    await approve(w, 'quotation', expired);
    await connectionOf(app).query.updateTable('quotations').set({ isExpired: true }).where('id', '=', expired).execute();
    expect((await post(w.admin, expired, { to: ['khach@example.test'] })).body.error?.reason).toBe(
      'SALES_QUOTATION_EXPIRED',
    );

    // 401 and 403: no session, and a member with no right on the quotation.
    expect((await anonymous(testApp, `/sales/quotations/${draft}/mail`)).status).toBe(401);
    expect((await anonymous(testApp, `/sales/quotations/${draft}/pdf`)).status).toBe(401);
    const one = await member(w, testApp);
    for (const reply of [
      await post(one, draft, { to: ['khach@example.test'] }),
      await call(one, `/sales/quotations/${draft}/mail`),
      await call(one, `/sales/quotations/${draft}/pdf`),
    ])
      expect([403, 404]).toContain(reply.status);

    // With Kế toán off and on the letter is the same, and no word of the books is in the file.
    try {
      for (const off of [true, false]) {
        await books(app, off, w.admin);
        const quotation = await quotationOf(w, customer, item);
        await approve(w, 'quotation', quotation);
        const count = smtp.mails.length;
        expect((await post(w.admin, quotation, { to: ['khach@example.test'] })).status).toBe(200);
        await arrived(count + 1);
        const text = execFileSync('pdftotext', ['-layout', '-', '-'], {
          input: smtp.mails[count]!.attachments[0]!.content,
        }).toString();
        expect(text).not.toMatch(/bút toán|tài khoản|\bGhi sổ\b/iu);
      }
    } finally {
      await books(app, false, w.admin);
    }

    // The email of the contact is on the quotation and is a line of its own in the send box.
    const buyer = await create(w.admin, 'customer', {
      name: `Khách ${randomUUID().slice(0, 6)}`,
      email: 'cty@example.test',
      contactName: 'Anh Minh',
    });
    // Nothing typed: the customer's address is taken; a typed one wins; a wrong one is refused at the field.
    const taken = await quotationOf(w, buyer, item);
    expect((await rowOf(app, 'quotations', taken)).contactEmail).toBe('cty@example.test');
    const typed = await quotationOf(w, buyer, item, { contactEmail: 'lien.he@example.test' });
    expect((await rowOf(app, 'quotations', typed)).contactEmail).toBe('lien.he@example.test');
    await expect(quotationOf(w, buyer, item, { contactEmail: 'khong-phai-email' })).rejects.toThrow(
      /contactEmail|INVALID/u,
    );
    await approve(w, 'quotation', taken);
    await approve(w, 'quotation', typed);

    // The box offers the contact's own address; the same as the company's is one line, not two.
    const mailView = (await call(w.admin, `/sales/quotations/${typed}/mail`)).body.data as unknown as Row;
    expect(mailView).toMatchObject({ customerEmail: 'cty@example.test', contactEmail: 'lien.he@example.test' });
    const same = (await call(w.admin, `/sales/quotations/${taken}/mail`)).body.data as unknown as Row;
    expect(same).toMatchObject({ customerEmail: 'cty@example.test', contactEmail: 'cty@example.test' });

    // The mail goes to the address the box sent.
    const countBefore = smtp.mails.length;
    const sentTo = await post(w.admin, typed, { to: ['lien.he@example.test'] });
    expect(sentTo.body.data).toMatchObject({ sent: ['lien.he@example.test'] });
    await arrived(countBefore + 1);
    expect(smtp.mails[countBefore]!.to).toContain('lien.he@example.test');
  },
  900_000,
);

bare(
  'with no mail set up the send is refused with a clear reason and the PDF is still given',
  async ({ app, testApp }) => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    const customer = await create(w.admin, 'customer', {
      name: `Khách ${randomUUID().slice(0, 6)}`,
      email: 'khach@example.test',
    });
    const quotation = await quotationOf(w, customer, await newItem(w));
    await approve(w, 'quotation', quotation);
    const view = (await call(w.admin, `/sales/quotations/${quotation}/mail`)).body.data as unknown as Row;
    expect(view.mail).toBe('notConfigured');
    expect((await post(w.admin, quotation, { to: ['khach@example.test'] })).body.error?.reason).toBe(
      'SALES_MAIL_NOT_CONFIGURED',
    );
    const response = await w.admin.fetch(`/sales/quotations/${quotation}/pdf`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    const words = execFileSync('pdftotext', ['-layout', '-', '-'], {
      input: Buffer.from(await response.arrayBuffer()),
    }).toString();
    expect(words).toMatch(/BÁO GIÁ|QUOTATION/u);
  },
  600_000,
);
