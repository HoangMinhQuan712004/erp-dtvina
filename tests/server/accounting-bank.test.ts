// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  YEAR,
  anonymous,
  call,
  create,
  knexOf,
  linesOf,
  payment,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  type Reply,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B15, the bank (docs/design/accounting-fields/gd2-ngan-hang.md; ERPNext bank_transaction.py, bank_reconciliation_tool.py,
 * bank_clearance.py, bank_reconciliation_statement.py, bank_statement_import_log.py): the transaction and its amounts, the
 * reconciliation tool, the clearance date, the rules, the statement import and the report.
 */
const DAY = (month: number, day: number) =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const mark = () => randomUUID().slice(0, 6);

interface Bank {
  readonly id: string;
  readonly ledger: string;
}
let setup: Promise<Bank> | undefined;
async function bankOf(w: World): Promise<Bank> {
  setup ??= (async () => {
    const bank = await create(w.admin, 'bank', { name: `[e2e] NH ${mark()}` });
    const id = await create(w.admin, 'bankAccount', {
      name: `[e2e] TK ${mark()}`,
      bank,
      isCompanyAccount: true,
      companyAccount: w.acc['112'],
      isDefaultAccount: true,
    });
    return { id, ledger: w.acc['112']! };
  })();
  return setup;
}

async function transaction(
  w: World,
  bank: Bank,
  values: Row,
  approve = true,
): Promise<string> {
  const id = await create(w.admin, 'bankTransaction', {
    date: DAY(6, 10),
    bankAccount: bank.id,
    ...values,
  });
  if (approve) {
    const done = await step(w, 'bankTransaction', id, 'submit');
    expect({ status: done.status, error: done.body.error }).toEqual({ status: 200, error: undefined });
  }
  return id;
}
const receipt = (w: World, bank: Bank, amount: number, values: Row = {}) => {
  const postingDate = (values.postingDate as string | undefined) ?? DAY(6, 10);
  return payment(w, {
    paymentType: 'receive',
    amount,
    values: { paidTo: bank.ledger, postingDate, chequeNo: `CH${mark()}`, chequeDate: postingDate, ...values },
  });
};
/** The transaction as stored: its fields and its matched rows. */
const txn = async (app: Parameters<typeof knexOf>[0], id: string) => {
  const values = await row(app, 'bankTransactions', id);
  for (const name of ['deposit', 'withdrawal', 'allocatedAmount', 'unallocatedAmount', 'includedFee', 'excludedFee'])
    values[name] = Number(values[name] ?? 0);
  const paymentEntries = await linesOf(app, 'bankTransactionPayments', id);
  return { body: { data: { values, number: values.number, lines: { paymentEntries } } } };
};
const db = (app: Parameters<typeof knexOf>[0], table: string, id: string) => row(app, table, id);
const bank = (w: World, path: string, body?: unknown, method = 'POST') =>
  call(w.admin, `/accounting/bank${path}`, body === undefined && method === 'GET' ? undefined : send(body, method));
const get = (w: World, path: string) => call(w.admin, `/accounting/bank${path}`);
const ok = (reply: Reply) => {
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: expect.any(Number),
    error: undefined,
  });
  expect(reply.status).toBeLessThan(300);
  return reply.body.data;
};
const reconcile = (w: World, id: string, vouchers: Row[]) =>
  bank(w, `/transactions/${id}/reconcile`, {
    vouchers: vouchers.map((item) => ({ paymentDocument: 'paymentEntry', ...item })),
  });

test('a transaction: amounts, fees, status and the numbering', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const id = await transaction(w, b, { deposit: 1_000_000, description: 'Lương tháng 6' });
  const saved = (await txn(app, id)).body.data;
  expect(saved.values).toMatchObject({
    bankTransactionStatus: 'unreconciled',
    allocatedAmount: 0,
    unallocatedAmount: 1_000_000,
  });
  expect(String(saved.number)).toMatch(/^GDNH-\d{4}-\d{5}$/u);
  // Both sides, or an included fee bigger than the withdrawal, are refused as ERPNext does.
  const both = await call(
    w.admin,
    '/documents/bankTransaction/records',
    send({ values: { date: DAY(6, 10), bankAccount: b.id, deposit: 10, withdrawal: 10, excludedFee: 1 } }),
  );
  expect(both.status).toBe(400);
  expect(reasonOf(both)).toBe('ACCOUNTING_BANK_EXCLUDED_FEE_BOTH');
  const fee = await call(
    w.admin,
    '/documents/bankTransaction/records',
    send({ values: { date: DAY(6, 10), bankAccount: b.id, withdrawal: 100, includedFee: 500 } }),
  );
  expect(reasonOf(fee)).toBe('ACCOUNTING_BANK_FEE_BIGGER');
  // An excluded fee on a withdrawal adds to the withdrawal; the included fee stays inside it.
  const out = await create(w.admin, 'bankTransaction', {
    date: DAY(6, 11),
    bankAccount: b.id,
    withdrawal: 1000,
    excludedFee: 20,
    includedFee: 5,
  });
  expect((await txn(app, out)).body.data.values).toMatchObject({ withdrawal: 1020, includedFee: 25 });
});

test('permissions: not logged in, no permission, and the administrator', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const id = await transaction(w, b, { deposit: 123_000 });
  for (const path of [
    `/accounting/bank/transactions?bankAccount=${b.id}`,
    `/accounting/bank/transactions/${id}/suggestions`,
    `/accounting/bank/clearance?account=${b.ledger}&fromDate=${DAY(1, 1)}&toDate=${DAY(12, 31)}`,
    `/accounting/bank/reports/bankReconciliationStatement?account=${b.ledger}&reportDate=${DAY(12, 31)}`,
    '/accounting/bank/statements',
  ]) {
    expect((await anonymous(testApp, path)).status).toBe(401);
    const denied = await call(w.stranger, path);
    expect({ path, status: denied.status }).toEqual({ path, status: 403 });
  }
  const writes: [string, unknown, string?][] = [
    [`/transactions/${id}/reconcile`, { vouchers: [{ paymentDocument: 'paymentEntry', paymentName: 'x' }] }],
    [`/transactions/${id}/unreconcile`, {}],
    [`/transactions/${id}/journal`, { secondAccount: b.ledger }],
    ['/rules/run', {}],
    ['/auto-reconcile', { bankAccount: b.id }],
    ['/closing-balance', { bankAccount: b.id, date: DAY(1, 1), balance: 1 }, 'PUT'],
    ['/clearance/voucher', { paymentDocument: 'paymentEntry', paymentEntry: 'x', clearanceDate: DAY(1, 1) }, 'PUT'],
  ];
  for (const [path, body, method] of writes) {
    const denied = await call(w.stranger, `/accounting/bank${path}`, send(body, method));
    expect({ path, status: denied.status }).toEqual({ path, status: 403 });
    const anon = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api/accounting/bank${path}`, {
        method: method ?? 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost' },
        body: JSON.stringify(body),
      }),
    );
    expect({ path, status: anon.status }).toEqual({ path, status: 401 });
  }
  expect((await get(w, `/transactions?bankAccount=${b.id}`)).status).toBe(200);
});

test('suggestions rank as ERPNext, a match clears the voucher, an unmatch gives it back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const ref = `REF${mark()}`;
  const exact = await receipt(w, b, 2_000_000, { chequeNo: ref });
  const sameAmount = await receipt(w, b, 2_000_000);
  const other = await receipt(w, b, 777_000);
  const id = await transaction(w, b, { deposit: 2_000_000, referenceNumber: ref, partyType: 'customer', party: w.customer });
  const list = ok(await get(w, `/transactions/${id}/suggestions?documentTypes=paymentEntry`)).rows as Row[];
  const ids = list.map((item) => item.id);
  expect(ids.indexOf(exact)).toBeLessThan(ids.indexOf(sameAmount));
  expect(ids.indexOf(sameAmount)).toBeLessThan(ids.indexOf(other));
  expect(list.find((item) => item.id === exact)!.rank).toBe(4);
  expect(list.find((item) => item.id === sameAmount)!.rank).toBe(3);
  // The screen names the party of each voucher (the suggestion row has no other way to say whose money it is).
  expect(list.find((item) => item.id === exact)).toHaveProperty('partyName');

  const done = ok(await reconcile(w, id, [{ paymentName: exact }]));
  expect(done).toMatchObject({ status: 'reconciled', allocatedAmount: 2_000_000, unallocatedAmount: 0 });
  expect((await db(app, 'paymentEntries', exact)).clearanceDate).toBeTruthy();
  // The voucher is held: another transaction cannot take it; the transaction has nothing left.
  const again = await reconcile(w, id, [{ paymentName: sameAmount }]);
  expect(reasonOf(again)).toBe('ACCOUNTING_BANK_FULLY_RECONCILED');
  const gone = ok(await get(w, `/transactions/${id}/suggestions?documentTypes=paymentEntry`)).rows as Row[];
  expect(gone.map((item) => item.id)).not.toContain(exact);

  const undone = ok(await bank(w, `/transactions/${id}/unreconcile`, {}));
  expect(undone).toMatchObject({ status: 'unreconciled', allocatedAmount: 0, unallocatedAmount: 2_000_000 });
  expect((await db(app, 'paymentEntries', exact)).clearanceDate).toBeNull();
});

test('one transaction with many vouchers, many transactions with one voucher, unallocated amounts', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const first = await receipt(w, b, 1_000_000);
  const second = await receipt(w, b, 500_000);
  const big = await transaction(w, b, { deposit: 1_500_000 });
  const many = ok(await reconcile(w, big, [{ paymentName: first }, { paymentName: second }]));
  expect(many).toMatchObject({ status: 'reconciled', unallocatedAmount: 0 });
  expect((await txn(app, big)).body.data.lines.paymentEntries).toHaveLength(2);
  ok(await bank(w, `/transactions/${big}/unreconcile-entry`, { paymentDocument: 'paymentEntry', paymentEntry: second }));
  expect((await txn(app, big)).body.data.values).toMatchObject({ allocatedAmount: 1_000_000, unallocatedAmount: 500_000, bankTransactionStatus: 'unreconciled' });
  expect((await db(app, 'paymentEntries', second)).clearanceDate).toBeNull();
  expect((await db(app, 'paymentEntries', first)).clearanceDate).toBeTruthy();

  // One voucher of 1,000,000 shared by two transactions of 600,000 and 400,000: each takes what it can.
  const shared = await receipt(w, b, 1_000_000);
  const t1 = await transaction(w, b, { deposit: 600_000 });
  const t2 = await transaction(w, b, { deposit: 400_000 });
  ok(await reconcile(w, t1, [{ paymentName: shared }]));
  expect((await db(app, 'paymentEntries', shared)).clearanceDate).toBeNull();
  const left = ok(await get(w, `/transactions/${t2}/suggestions?documentTypes=paymentEntry`)).rows as Row[];
  expect(left.find((item) => item.id === shared)!.paidAmount).toBe(400_000);
  ok(await reconcile(w, t2, [{ paymentName: shared }]));
  expect((await db(app, 'paymentEntries', shared)).clearanceDate).toBeTruthy();
  // A cancelled voucher lets its transactions go (remove_from_bank_transaction).
  const out = await step(w, 'paymentEntry', shared, 'cancel');
  expect(out.status).toBe(200);
  expect((await txn(app, t1)).body.data.values).toMatchObject({ allocatedAmount: 0, unallocatedAmount: 600_000 });
  expect((await txn(app, t2)).body.data.values).toMatchObject({ allocatedAmount: 0, unallocatedAmount: 400_000 });
  // A voucher that does not touch the bank's ledger account is refused.
  const cashOnly = await payment(w, { paymentType: 'receive', amount: 5_000 });
  const refused = await reconcile(w, t1, [{ paymentName: cashOnly }]);
  expect(reasonOf(refused)).toBe('ACCOUNTING_BANK_NOT_AFFECTING');
});

test('a voucher made from a transaction: journal, receipt, payment; unmatching cancels it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const expense = (
    await (await knexOf(app))('accounts').select('id').where({ root_type: 'expense', is_group: false }).first()
  ).id as string;
  const fee = await transaction(w, b, { withdrawal: 55_000, description: 'Phí quản lý' });
  const made = ok(await bank(w, `/transactions/${fee}/journal`, { secondAccount: expense, referenceNumber: `JE${mark()}`, referenceDate: DAY(6, 10) }));
  expect(made.transaction).toMatchObject({ status: 'reconciled', unallocatedAmount: 0 });
  const voucher = made.voucher as { type: string; id: string };
  expect(voucher.type).toBe('journalEntry');
  expect((await db(app, 'journalEntries', voucher.id)).status).toBe('approved');
  const rows = (await txn(app, fee)).body.data.lines.paymentEntries as Row[];
  expect(rows[0]).toMatchObject({ paymentDocument: 'journalEntry', reconciliationType: 'voucherCreated' });
  ok(await bank(w, `/transactions/${fee}/unreconcile`, {}));
  expect((await db(app, 'journalEntries', voucher.id)).status).toBe('cancelled');
  expect((await txn(app, fee)).body.data.values.bankTransactionStatus).toBe('unreconciled');

  const inbound = await transaction(w, b, { deposit: 3_000_000 });
  const paid = ok(
    await bank(w, `/transactions/${inbound}/payment`, { partyType: 'customer', party: w.customer, referenceNumber: 'R-IN', referenceDate: DAY(5, 1) }),
  );
  expect(paid.voucher.type).toBe('paymentEntry');
  const entry = await db(app, 'paymentEntries', paid.voucher.id);
  expect(entry).toMatchObject({ status: 'approved', paymentType: 'receive' });
  expect(Number(entry.paidAmount)).toBe(3_000_000);
  expect(entry.clearanceDate).toBeTruthy();
  const outbound = await transaction(w, b, { withdrawal: 900_000 });
  const pay = ok(await bank(w, `/transactions/${outbound}/payment`, { partyType: 'supplier', party: w.supplier, referenceNumber: 'R-OUT', referenceDate: DAY(5, 1) }));
  expect((await db(app, 'paymentEntries', pay.voucher.id)).paymentType).toBe('pay');
  // `allowEdit` only answers the draft, saves nothing.
  const draftOf = await transaction(w, b, { withdrawal: 1_000 });
  const draft = ok(await bank(w, `/transactions/${draftOf}/journal`, { secondAccount: expense, allowEdit: true }));
  expect(draft.draft.type).toBe('journalEntry');
  expect((await txn(app, draftOf)).body.data.lines.paymentEntries).toHaveLength(0);
  // A receivable account needs a party.
  const receivable = await bank(w, `/transactions/${draftOf}/journal`, { secondAccount: w.acc['113'] });
  expect(reasonOf(receivable)).toBe('ACCOUNTING_BANK_PARTY_REQUIRED');
  expect((await txn(app, draftOf)).body.data.lines.paymentEntries).toHaveLength(0);
});

test('the clearance date: the tool, the checks, and the report', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const id = await receipt(w, b, 4_321_000, { postingDate: DAY(3, 5) });
  const query = `account=${b.ledger}&fromDate=${DAY(3, 1)}&toDate=${DAY(3, 31)}`;
  const listed = ok(await get(w, `/clearance?${query}`)).rows as Row[];
  expect(listed.find((item) => item.paymentEntry === id)).toMatchObject({ paymentDocument: 'paymentEntry', amount: 4_321_000 });
  const before = await bank(w, '/clearance/voucher', { paymentDocument: 'paymentEntry', paymentEntry: id, clearanceDate: DAY(3, 4) }, 'PUT');
  expect(reasonOf(before)).toBe('ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING');
  const set = await bank(
    w,
    '/clearance',
    { account: b.ledger, fromDate: DAY(3, 1), toDate: DAY(3, 31), rows: [{ paymentDocument: 'paymentEntry', paymentEntry: id, clearanceDate: DAY(3, 8) }] },
    'PUT',
  );
  expect(ok(set).rows).toHaveLength(1);
  expect(String((await db(app, 'paymentEntries', id)).clearanceDate).slice(0, 10)).toBe(DAY(3, 8));
  const stillListed = ok(await get(w, `/clearance?${query}`)).rows as Row[];
  expect(stillListed.map((item) => item.paymentEntry)).not.toContain(id);
  expect((ok(await get(w, `/clearance?${query}&includeReconciledEntries=true`)).rows as Row[]).map((item) => item.paymentEntry)).toContain(id);

  // The report: a voucher cleared after the report date is a bank-side item and the formula holds.
  const report = ok(await get(w, `/reports/bankReconciliationStatement?account=${b.ledger}&reportDate=${DAY(3, 6)}`));
  expect(report.rows.map((item: Row) => item.paymentEntry)).toContain(id);
  expect(report.calculatedBankBalance).toBeCloseTo(
    report.balanceAsPerSystem - report.totalDebit + report.totalCredit + report.amountsNotReflectedInSystem,
    2,
  );
  const clearedBy = ok(await get(w, `/reports/bankReconciliationStatement?account=${b.ledger}&reportDate=${DAY(3, 9)}`));
  expect(clearedBy.rows.map((item: Row) => item.paymentEntry)).not.toContain(id);
  // A voucher a transaction holds keeps its clearance date until it is unreconciled (validate_clearance_date).
  const held = await receipt(w, b, 31_000, { postingDate: DAY(4, 2) });
  const heldTxn = await transaction(w, b, { deposit: 31_000, date: DAY(4, 3) });
  ok(await reconcile(w, heldTxn, [{ paymentName: held }]));
  const refused = await bank(w, '/clearance/voucher', { paymentDocument: 'paymentEntry', paymentEntry: held, clearanceDate: null }, 'PUT');
  expect(reasonOf(refused)).toBe('ACCOUNTING_BANK_CLEARANCE_RECONCILED');
  ok(await bank(w, `/transactions/${heldTxn}/unreconcile`, {}));
  ok(await bank(w, '/clearance/voucher', { paymentDocument: 'paymentEntry', paymentEntry: held, clearanceDate: DAY(4, 5) }, 'PUT'));
});

test('the closing balance, older transactions and the rules', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  ok(await bank(w, '/closing-balance', { bankAccount: b.id, date: DAY(2, 28), balance: 9_000_000 }, 'PUT'));
  ok(await bank(w, '/closing-balance', { bankAccount: b.id, date: DAY(2, 28), balance: 9_500_000 }, 'PUT'));
  expect(ok(await get(w, `/closing-balance?bankAccount=${b.id}&date=${DAY(3, 31)}`))).toMatchObject({ balance: 9_500_000 });
  const rows = await (await knexOf(app))('bank_account_balances').where('bank_account', b.id);
  expect(rows).toHaveLength(1);

  const key = mark();
  const rule = await create(
    w.admin,
    'bankTransactionRule',
    { name: `[e2e] luật ${key}`, transactionType: 'any', classifyAs: 'bankEntry', bankEntryType: 'singleAccount', account: (await (await knexOf(app))('accounts').select('id').where({ root_type: 'expense', is_group: false }).first()).id as string },
    { lines: { descriptionRules: [{ values: { check: 'contains', value: `MATCH${key}` } }] } },
  );
  const hit = await transaction(w, b, { withdrawal: 10, description: `thanh toan MATCH${key} xxx` });
  const miss = await transaction(w, b, { withdrawal: 10, description: 'khác' });
  const run = ok(await bank(w, '/rules/run', { force: true }));
  expect(run.matched).toBeGreaterThanOrEqual(1);
  expect((await txn(app, hit)).body.data.values).toMatchObject({ isRuleEvaluated: true, matchedTransactionRule: rule });
  expect((await txn(app, miss)).body.data.values.matchedTransactionRule ?? null).toBeNull();
  const again = ok(await bank(w, '/rules/run', { force: true }));
  expect(again.matched).toBe(run.matched);
  expect((await txn(app, hit)).body.data.values.matchedTransactionRule).toBe(rule);
  // The voucher the rule describes.
  const made = ok(await bank(w, `/transactions/${hit}/rule-voucher`, {}));
  expect(made.voucher.type).toBe('journalEntry');
});

test('a statement: columns, duplicates, per-row errors, the closing balance, undo', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const b = await bankOf(w);
  const key = mark();
  const csv = [
    'Some bank statement',
    'Date,Description,Reference,Debit,Credit,Balance',
    `15/05/${YEAR},Chuyển khoản ${key} A,R-${key}-1,,"1,200,000",11200000`,
    `16/05/${YEAR},Rút tiền ${key},R-${key}-2,"300,000",,10900000`,
    `31/02/${YEAR},Dòng lỗi,R-${key}-3,"50,000",,10850000`,
    `17/05/${YEAR},Chuyển khoản ${key} B,R-${key}-4,,"800,000",11650000`,
  ].join('\n');
  const upload = async (text: string, extra: Record<string, string> = {}) => {
    const form = new FormData();
    form.append('file', new Blob([text]), 'sao-ke.csv');
    form.append('bankAccount', b.id);
    form.append('locale', 'en-US');
    for (const [name, value] of Object.entries(extra)) form.append(name, value);
    const response = await w.admin.fetch('/accounting/bank/statements', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'Idempotency-Key': `${Date.now()}.${randomUUID()}` },
      body: form,
    });
    return { status: response.status, body: (await response.json()) as Reply['body'] };
  };
  const first = await upload(csv);
  expect({ status: first.status, error: first.body.error }).toEqual({ status: 201, error: undefined });
  const data = first.body.data;
  expect(data.detected).toMatchObject({ headerIndex: 1, dateFormat: '%d/%m/%Y', amountFormat: 'separateColumns' });
  expect(data.log).toMatchObject({ numberOfTransactions: 4, totalDebits: 300_000, totalCredits: 2_000_000, closingBalance: 11_650_000, endDate: `${YEAR}-05-17` });
  expect(data.task.status).toBe('previewed');
  expect(data.task.counts).toMatchObject({ created: 3 });
  const confirmed = await call(w.admin, `/accounting/bank/statements/${data.task.id}/confirm`, send({}));
  expect(confirmed.status).toBe(202);
  await waitFor(async () => (await call(w.admin, `/excel/tasks?type=bankTransaction`)).body.data?.find((t: Row) => t.id === data.task.id)?.status === 'completed');
  const imported = (await (await knexOf(app))('bank_transactions').where('bank_account', b.id).where('reference_number', 'like', `R-${key}-%`).orderBy('date')) as Row[];
  expect(imported).toHaveLength(3);
  expect(imported.every((item) => item.status === 'approved')).toBe(true);
  expect(Number(imported[0]!.deposit)).toBe(1_200_000);
  expect(ok(await get(w, `/closing-balance?bankAccount=${b.id}&date=${DAY(5, 31)}`))).toMatchObject({ balance: 11_650_000 });
  expect((await call(w.admin, `/accounting/bank/statements/${data.log.id}`)).body.data).toMatchObject({ status: 'completed' });
  // The bank keeps the columns for the next file.
  const mapping = await (await knexOf(app))('bank_transaction_mappings');
  expect(mapping.map((item: Row) => item.file_field)).toEqual(expect.arrayContaining(['Date', 'Debit', 'Credit']));

  // The same file again: as ERPNext, nothing is left out; the lines the account holds come back as conflicts.
  const second = await upload(csv);
  expect(second.status).toBe(201);
  expect(second.body.data.task.counts).toMatchObject({ created: 3 });
  expect((second.body.data.conflicts as Row[]).length).toBeGreaterThanOrEqual(3);
  // An unreadable line is left out and named by its row; the others are all imported.
  const more = await upload(`${csv}\n18/05/${YEAR},Mới ${key},R-${key}-5,,"100,000",11750000`);
  expect(more.status).toBe(201);
  expect(more.body.data.log.numberOfTransactions).toBe(5);
  expect(more.body.data.task.counts).toMatchObject({ created: 4 });
  const reasons = (more.body.data.skipped as Row[]).map((item) => [item.row, item.reason]);
  expect(reasons).toEqual([[5, 'ACCOUNTING_BANK_STATEMENT_DATE']]);
  // Without a date or an amount column it is refused.
  const none = await upload('a,b\n1,2');
  expect(reasonOf(none as Reply)).toBe('ACCOUNTING_BANK_STATEMENT_MAPPING');

  // Undo cancels what the import made.
  const undo = await call(w.admin, `/excel/imports/${data.task.id}/undo`, send({}));
  expect(undo.status).toBe(202);
  await waitFor(async () => (await call(w.admin, `/excel/tasks?type=bankTransaction`)).body.data?.find((t: Row) => t.id === data.task.id)?.status === 'undone');
  const after = (await (await knexOf(app))('bank_transactions').where('bank_account', b.id).where('reference_number', 'like', `R-${key}-%`)) as Row[];
  expect(after.filter((item) => item.status === 'cancelled').length).toBeGreaterThanOrEqual(3);
});

async function waitFor(check: () => Promise<boolean>, tries = 100): Promise<void> {
  for (let at = 0; at < tries; at += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('waited too long');
}
