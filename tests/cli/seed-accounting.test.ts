// @vitest-environment node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  bindTestAppCommand,
  createTestAppConfig,
  runAppCommand,
} from '@nocobase/app-testing/cli';
import { AppCommand } from '@nocobase/app-cli';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';
import { describe, expect, it } from 'vitest';

import { resolveStandaloneAppRuntime } from '@nocobase/app-server/node';

import { accountingServiceToken } from '../../server/accounting/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createApp } from '../../server/app.js';
import appRuntime from '../../server/runtime.js';
import SeedAccounting from '../../cli/commands/dev/seed-accounting.js';
import {
  BANK_ACCOUNTS,
  BANK_LEDGER_ACCOUNTS,
  BANKS,
  COMPANY_NAME,
  COMPANY_TAX_ID,
  CUSTOMERS,
  ITEMS,
  JOURNAL_ENTRIES,
  SUPPLIERS,
} from '../../cli/commands/dev/lib/accounting-sample-data.js';
import {
  ADVANCE_RECONCILIATION,
  INVOICES,
  OPENING_INVOICES,
  PAYMENTS,
} from '../../cli/commands/dev/lib/accounting-sample-invoices.js';
import {
  sampleTaxId,
  taxIdChecksumOk,
} from '../../cli/commands/dev/lib/accounting-sample.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const rootDir = fileURLToPath(new URL('../../', import.meta.url));

type Row = Record<string, unknown>;
const TREES = [
  ['costCenters', 'parentCostCenter'],
  ['customerGroups', 'parentCustomerGroup'],
  ['territories', 'parentTerritory'],
  ['supplierGroups', 'parentSupplierGroup'],
  ['itemGroups', 'parentItemGroup'],
  ['accounts', 'parentAccount'],
] as const;

/** Reads what the seed wrote, straight from the tables, to check the rules held (the tree columns, leaf links). */
class Inspect extends AppCommand {
  public async run(): Promise<unknown> {
    await this.parse(Inspect);
    return this.withApp(async ({ app }) => {
      await app.start();
      const connection = app.container
        .resolve(databaseManagerToken)
        .connection();
      const all = (table: string) =>
        connection.query.selectFrom(table).selectAll().execute<Row>();
      const brokenTrees: Record<string, number> = {};
      for (const [table, parentField] of TREES) {
        const rows = await all(table);
        const byId = new Map(rows.map((row) => [String(row.id), row]));
        const lefts = new Set<number>();
        let broken = 0;
        for (const row of rows) {
          const lft = Number(row.lft);
          const rgt = Number(row.rgt);
          if (!(lft < rgt) || lefts.has(lft)) broken += 1;
          lefts.add(lft);
          const isGroup = row.isGroup === true || row.isGroup === 1;
          // A leaf spans nothing: its right column follows its left one.
          if (!isGroup && rgt !== lft + 1) broken += 1;
          const parent = row[parentField]
            ? byId.get(String(row[parentField]))
            : undefined;
          if (row[parentField] && !parent) broken += 1;
          if (parent && !(Number(parent.lft) < lft && rgt < Number(parent.rgt)))
            broken += 1;
        }
        brokenTrees[table] = broken;
      }
      const isGroup = (value: unknown) => value === true || value === 1;
      const customers = await all('customers');
      const suppliers = await all('suppliers');
      const groups = new Map(
        (await all('customerGroups')).map((r) => [String(r.id), r]),
      );
      const territories = new Map(
        (await all('territories')).map((r) => [String(r.id), r]),
      );
      const supplierGroups = new Map(
        (await all('supplierGroups')).map((r) => [String(r.id), r]),
      );
      const accounts = new Map(
        (await all('accounts')).map((r) => [String(r.id), r]),
      );
      const bankAccounts = await all('bankAccounts');
      const byNumber = new Map(
        [...accounts.values()].map((r) => [String(r.accountNumber), r]),
      );
      const company = (await all('companies'))[0]!;
      const modes = new Map(
        (await all('modeOfPayments')).map((r) => [String(r.id), r]),
      );
      const bankTree = {
        parentIsGroup: isGroup(byNumber.get('112')?.isGroup),
        parentType: byNumber.get('112')?.accountType ?? null,
        parentOf: Object.fromEntries(
          BANK_LEDGER_ACCOUNTS.map((l) => [
            l.number,
            accounts.get(String(byNumber.get(l.number)?.parentAccount))
              ?.accountNumber,
          ]),
        ),
        names: Object.fromEntries(
          BANK_LEDGER_ACCOUNTS.map((l) => [
            l.number,
            byNumber.get(l.number)?.name,
          ]),
        ),
        defaultBank: accounts.get(String(company.defaultBankAccount))
          ?.accountNumber,
        bankAccountLedgers: Object.fromEntries(
          bankAccounts.map((b) => [
            b.name,
            accounts.get(String(b.companyAccount))?.accountNumber,
          ]),
        ),
        modeLedgers: Object.fromEntries(
          (await all('modeOfPaymentAccounts')).map((r) => [
            modes.get(String(r.documentId))?.name,
            accounts.get(String(r.defaultAccount))?.accountNumber,
          ]),
        ),
      };
      return {
        bankTree,
        brokenTrees,
        customersOnGroup: customers.filter(
          (c) =>
            c.customerGroup &&
            isGroup(groups.get(String(c.customerGroup))?.isGroup),
        ).length,
        customersOnGroupTerritory: customers.filter(
          (c) =>
            c.territory &&
            isGroup(territories.get(String(c.territory))?.isGroup),
        ).length,
        suppliersOnGroup: suppliers.filter(
          (s) =>
            s.supplierGroup &&
            isGroup(supplierGroups.get(String(s.supplierGroup))?.isGroup),
        ).length,
        suppliersOnHold: suppliers.filter(
          (s) => s.onHold === true || s.onHold === 1,
        ).length,
        customerTaxIds: customers.map((c) => c.taxId).filter(Boolean),
        customerCreditRows: (await all('customerCreditLimits')).length,
        customerAccountRows: (await all('customerAccounts')).length,
        bankAccountTypes: bankAccounts.map(
          (b) => accounts.get(String(b.companyAccount))?.accountType,
        ),
        itemDefaultRows: (await all('itemDefaultRows')).length,
        itemTaxRows: (await all('itemTaxRows')).length,
        priceListLines: (await all('priceListLines')).length,
        companyTaxId: (await all('companies'))[0]?.taxId,
        companyName: (await all('companies'))[0]?.companyName,
        templateRows: (await all('paymentTermsTemplateDetails')).length,
        journals: (await all('journalEntries')).map((j) => ({
          remark: j.userRemark,
          status: j.status,
          postingStatus: j.postingStatus,
          isOpening: j.isOpening === true || j.isOpening === 1,
        })),
        salesInvoices: (await all('salesInvoices')).map((i) => ({
          remarks: i.remarks,
          status: i.status,
          paymentStatus: i.paymentStatus,
          isReturn: i.isReturn === true || i.isReturn === 1,
          isOpening: i.isOpening === true || i.isOpening === 1,
          outstanding: Number(i.outstandingAmount),
        })),
        purchaseInvoices: (await all('purchaseInvoices')).map((i) => ({
          remarks: i.remarks,
          status: i.status,
          paymentStatus: i.paymentStatus,
          isOpening: i.isOpening === true || i.isOpening === 1,
          outstanding: Number(i.outstandingAmount),
        })),
        payments: (await all('paymentEntries')).map((p) => ({
          remarks: p.remarks,
          status: p.status,
          postingStatus: p.postingStatus,
          unallocated: Number(p.unallocatedAmount),
        })),
        invoiceLedgerRows: (await all('glEntries')).filter(
          (g) =>
            g.voucherType === 'salesInvoice' ||
            g.voucherType === 'purchaseInvoice',
        ).length,
        journalLedgerRows: (await all('glEntries')).filter(
          (g) => g.voucherType === 'journalEntry',
        ).length,
      };
    });
  }
}

/**
 * Test only: puts the bank accounts back in the shape the first version of the sample made (112 a leaf that the company and
 * the first bank account use, 1121 and 1122 beside it, mode of payment on 112), through the services, to see the seed repair it.
 */
class OldBankShape extends AppCommand {
  public async run(): Promise<unknown> {
    await this.parse(OldBankShape);
    return this.withApp(async ({ app }) => {
      await app.start();
      const connection = app.container
        .resolve(databaseManagerToken)
        .connection();
      const user = await connection.query
        .selectFrom('user')
        .select(['id'])
        .orderBy('createdAt', 'asc')
        .executeTakeFirstOrThrow<{ id: string }>();
      const caller = {
        authz: app.container
          .resolve(authorizationToken)
          .for({ principal: { type: 'user', id: user.id } }),
        userId: user.id,
      };
      const documents = app.container.resolve(documentServiceToken);
      const accounting = app.container.resolve(accountingServiceToken);
      const idOf = async (table: string, column: string, value: string) =>
        (
          await connection.query
            .selectFrom(table)
            .select(['id'])
            .where(column, '=', value)
            .executeTakeFirstOrThrow<{ id: string }>()
        ).id;
      const id112 = await idOf('accounts', 'accountNumber', '112');
      const parent = (
        await connection.query
          .selectFrom('accounts')
          .select(['parentAccount'])
          .where('id', '=', id112)
          .executeTakeFirstOrThrow<{ parentAccount: string }>()
      ).parentAccount;
      for (const number of ['1121', '1122', '1123'])
        await documents.update(
          caller,
          'account',
          await idOf('accounts', 'accountNumber', number),
          { parentAccount: parent },
        );
      await documents.update(caller, 'account', id112, {
        isGroup: false,
        accountType: 'bank',
      });
      await accounting.updateCompany(user.id, { defaultBankAccount: id112 });
      const bankAccount = (name: string) => idOf('bankAccounts', 'name', name);
      await documents.update(
        caller,
        'bankAccount',
        await bankAccount(BANK_ACCOUNTS[0].name),
        { companyAccount: id112 },
      );
      await documents.update(
        caller,
        'bankAccount',
        await bankAccount(BANK_ACCOUNTS[1].name),
        { companyAccount: await idOf('accounts', 'accountNumber', '1121') },
      );
      await documents.update(
        caller,
        'account',
        await idOf('accounts', 'accountNumber', '1121'),
        { name: 'Tiền gửi ngân hàng Techcombank' },
      );
      for (const mode of ['Chuyển khoản', 'Thẻ'])
        await documents.update(
          caller,
          'modeOfPayment',
          await idOf('modeOfPayments', 'name', mode),
          {},
          { accounts: [{ values: { defaultAccount: id112 } }] },
        );
      return { done: true };
    });
  }
}

/** Test only: takes a sales tax template out by SQL, to see the seed make it again from the chart. */
class DropSalesTax extends AppCommand {
  public async run(): Promise<unknown> {
    await this.parse(DropSalesTax);
    return this.withApp(async ({ app }) => {
      await app.start();
      const connection = app.container
        .resolve(databaseManagerToken)
        .connection();
      const found = await connection.query
        .selectFrom('salesTaxesAndChargesTemplates')
        .select(['id'])
        .where('name', '=', 'Thuế GTGT 10%')
        .executeTakeFirst<{ id: string }>();
      if (!found) return { dropped: 0 };
      await connection.query
        .deleteFrom('salesTaxesAndCharges')
        .where('documentId', '=', found.id)
        .execute();
      await connection.query
        .deleteFrom('salesTaxesAndChargesTemplates')
        .where('id', '=', found.id)
        .execute();
      return { dropped: 1 };
    });
  }
}

interface Result {
  dryRun: boolean;
  created: number;
  report: Record<string, { created: number; existing: number }>;
  notes: string[];
}

describe('app dev seed-accounting', () => {
  it('has valid sample tax numbers', () => {
    expect(taxIdChecksumOk(COMPANY_TAX_ID)).toBe(true);
    for (const customer of CUSTOMERS.filter((c) => c.type !== 'individual'))
      expect(taxIdChecksumOk(sampleTaxId(customer.name))).toBe(true);
    for (const supplier of SUPPLIERS)
      expect(taxIdChecksumOk(sampleTaxId(supplier.name))).toBe(true);
    expect(taxIdChecksumOk('0312345678')).toBe(false);
  });

  it('refuses without --confirm-dev and in production, then fills an empty database once', async () => {
    const config = await createTestAppConfig({
      connections: ['main'],
      config: {
        database: {
          connections: {
            main: {
              migrations: {
                autoRun: true,
                sources: [
                  {
                    packageName: packageMetadata.name,
                    directory: path.join(rootDir, 'database/main/migrations'),
                  },
                ],
              },
            },
          },
        },
        app: { publicOrigin: 'http://localhost' },
        auth: {
          secret: 'test-auth-secret-at-least-32-characters',
          trustedOrigins: ['http://localhost'],
        },
      },
    });
    const run = (...args: string[]) =>
      runAppCommand(
        bindTestAppCommand(SeedAccounting, {
          rootDir,
          config,
          id: 'app:dev:seed-accounting',
          // The conventional loader runs through plain Node, which cannot read the `.js` specifiers of TypeScript sources.
          loadRuntime: (options) =>
            resolveStandaloneAppRuntime(appRuntime, {
              rootDir,
              configPath: config.path,
              consoleLogStream: 'stderr',
              env: { APP_STORAGE_DIR: path.join(config.directory, 'storage') },
              ...options,
            }),
          createApp,
        }),
        [...args, '--json'],
      );
    const other = (command: typeof AppCommand) =>
      runAppCommand(
        bindTestAppCommand(command, {
          rootDir,
          config,
          id: 'app:other',
          loadRuntime: (options) =>
            resolveStandaloneAppRuntime(appRuntime, {
              rootDir,
              configPath: config.path,
              consoleLogStream: 'stderr',
              env: { APP_STORAGE_DIR: path.join(config.directory, 'storage') },
              ...options,
            }),
          createApp,
        }),
        ['--json'],
      );
    try {
      const refused = await run();
      expect(refused.exitCode).toBe(2);
      expect(refused.json()).toMatchObject({
        ok: false,
        error: { code: 'CONFIRM_DEV_REQUIRED' },
      });

      const first = await run('--confirm-dev');
      expect(first.error).toBeUndefined();
      expect(JSON.stringify(first.json()).slice(0, 1500)).toContain(
        '"ok":true',
      );
      const firstJson = first.json() as unknown as { result: Result };
      const report = firstJson.result.report;
      expect(report.costCenter!.created).toBe(10);
      expect(report.fiscalYear!.created).toBe(2);
      expect(report.bank!.created).toBe(BANKS.length);
      expect(report.bankAccount!.created).toBe(BANK_ACCOUNTS.length);
      expect(report.modeOfPayment!.created).toBe(3);
      expect(report.customer!.created).toBe(CUSTOMERS.length);
      expect(report.supplier!.created).toBe(SUPPLIERS.length);
      expect(report.item!.created).toBe(ITEMS.length);
      expect(report.priceList!.created).toBe(3);
      expect(report.customerGroup!.created).toBe(10);
      expect(report.supplierGroup!.created).toBe(7);
      expect(report.territory!.created).toBe(15);
      expect(report.itemGroup!.created).toBe(19);
      // The sample entries and the partial receipt of one invoice.
      expect(report.journalEntry!.created).toBe(JOURNAL_ENTRIES.length + 1);
      expect(report.salesInvoice!.created).toBe(
        INVOICES.filter((i) => i.kind === 'salesInvoice').length + OPENING_INVOICES.filter((i) => i.kind === 'sales').length,
      );
      expect(report.purchaseInvoice!.created).toBe(
        INVOICES.filter((i) => i.kind === 'purchaseInvoice').length + OPENING_INVOICES.filter((i) => i.kind === 'purchase').length,
      );

      // What the rules did: nested-set columns, leaf links, one-row tables, valid numbers.
      const inspected = (await other(Inspect)).json() as unknown as {
        result: Record<string, any>;
      };
      const seen = inspected.result;
      expect(seen.brokenTrees).toEqual({
        costCenters: 0,
        customerGroups: 0,
        territories: 0,
        supplierGroups: 0,
        itemGroups: 0,
        accounts: 0,
      });
      expect(seen.customersOnGroup).toBe(0);
      expect(seen.customersOnGroupTerritory).toBe(0);
      expect(seen.suppliersOnGroup).toBe(0);
      expect(seen.suppliersOnHold).toBe(
        SUPPLIERS.filter((s) => s.onHold).length,
      );
      expect(seen.customerTaxIds).toHaveLength(
        CUSTOMERS.filter((c) => c.type !== 'individual').length,
      );
      for (const taxId of seen.customerTaxIds)
        expect(taxIdChecksumOk(taxId)).toBe(true);
      expect(seen.customerCreditRows).toBe(
        CUSTOMERS.filter((c) => c.creditLimit).length,
      );
      expect(seen.customerAccountRows).toBe(
        CUSTOMERS.filter((c) => c.ownReceivable).length,
      );
      expect(seen.bankAccountTypes).toEqual(['bank', 'bank', 'bank']);
      const rightBankTree = {
        parentIsGroup: true,
        parentType: null,
        parentOf: { '1121': '112', '1122': '112', '1123': '112' },
        names: Object.fromEntries(
          BANK_LEDGER_ACCOUNTS.map((l) => [l.number, l.name]),
        ),
        defaultBank: '1121',
        bankAccountLedgers: Object.fromEntries(
          BANK_ACCOUNTS.map((b) => [b.name, b.ledger]),
        ),
        modeLedgers: { 'Tiền mặt': '111', 'Chuyển khoản': '1121', Thẻ: '1121' },
      };
      expect(seen.bankTree).toEqual(rightBankTree);
      expect(seen.itemDefaultRows).toBe(ITEMS.length);
      expect(seen.itemTaxRows).toBe(ITEMS.filter((i) => i.tax).length);
      expect(seen.priceListLines).toBeGreaterThan(ITEMS.length * 2);
      expect(seen.companyTaxId).toBe(COMPANY_TAX_ID);
      // The books started as "Công ty": the sample gives it a real name (a name a person set would stay).
      expect(seen.companyName).toBe(COMPANY_NAME);
      // The journal entries are approved and posted: two opening entries and one expense, one ledger line for each entry line.
      expect(seen.journals).toHaveLength(JOURNAL_ENTRIES.length + 1);
      for (const journal of seen.journals) {
        expect(journal.status).toBe('approved');
        expect(journal.postingStatus).toBe('posted');
      }
      expect(
        seen.journals.filter((journal: Row) => journal.isOpening),
      ).toHaveLength(
        JOURNAL_ENTRIES.filter((e) => e.voucherType === 'openingEntry').length,
      );
      expect(seen.journalLedgerRows).toBe(
        JOURNAL_ENTRIES.reduce((sum, e) => sum + e.lines.length, 0) + 2,
      );
      // The invoices: approved ones are posted, drafts are not, the return is one of the sales invoices, and the receipt
      // left one invoice partly paid.
      const sales = seen.salesInvoices as Row[];
      const purchases = seen.purchaseInvoices as Row[];
      expect(sales).toHaveLength(
        INVOICES.filter((i) => i.kind === 'salesInvoice').length + OPENING_INVOICES.filter((i) => i.kind === 'sales').length,
      );
      expect(purchases).toHaveLength(
        INVOICES.filter((i) => i.kind === 'purchaseInvoice').length + OPENING_INVOICES.filter((i) => i.kind === 'purchase').length,
      );
      // B8: the two opening invoices were made through the opening invoice tool, approved, with their number in the remarks.
      for (const opening of OPENING_INVOICES) {
        const list = opening.kind === 'sales' ? sales : purchases;
        const found = list.filter((i) =>
          String(i.remarks).includes(opening.invoiceNumber),
        );
        expect(found).toHaveLength(1);
        expect(found[0]).toMatchObject({
          isOpening: true,
          status: 'approved',
          outstanding: opening.outstandingAmount,
        });
      }
      expect(sales.filter((i) => i.isReturn)).toHaveLength(1);
      expect(sales.filter((i) => i.status === 'draft')).toHaveLength(
        INVOICES.filter((i) => i.kind === 'salesInvoice' && i.draft).length,
      );
      expect(new Set(sales.map((i) => i.paymentStatus))).toEqual(
        new Set(['draft', 'unpaid', 'overdue', 'partlyPaid', 'paid', 'return']),
      );
      expect(new Set(purchases.map((i) => i.paymentStatus))).toEqual(
        new Set(['draft', 'unpaid', 'overdue', 'paid']),
      );
      expect(seen.invoiceLedgerRows).toBeGreaterThan(20);
      // The payment entries are approved and posted; one is an advance no invoice has taken, and a rerun makes none more.
      const payments = seen.payments as Row[];
      expect(payments).toHaveLength(PAYMENTS.length);
      for (const payment of payments) {
        expect(payment.status).toBe('approved');
        expect(payment.postingStatus).toBe('posted');
      }
      // The one advance is reconciled against the customer's overdue invoice (B7b), so none holds an amount any more.
      expect(payments.filter((p) => p.unallocated > 0)).toHaveLength(
        PAYMENTS.filter((p) => !p.invoice).length - 1,
      );
      const advanced = payments.find(
        (p) => p.remarks === ADVANCE_RECONCILIATION.payment,
      );
      expect(advanced?.unallocated).toBe(0);
      const taken = sales.find(
        (i) => i.remarks === ADVANCE_RECONCILIATION.invoice,
      );
      expect(taken?.status).toBe('approved');
      expect(taken?.outstanding).toBeGreaterThan(0);

      // The second run finds everything by name and writes nothing.
      const second = await run('--confirm-dev');
      expect(second.error).toBeUndefined();
      const secondJson = second.json() as unknown as {
        status: string;
        result: Result;
      };
      expect(secondJson.result.created).toBe(0);
      expect(secondJson.status).toBe('success-noop');
      expect(secondJson.result.report.customer).toEqual({
        created: 0,
        existing: CUSTOMERS.length,
      });

      // The older shape (112 a leaf, the default, in use) is repaired through the rules, once, and a rerun is quiet.
      // Each command is a new process in real use. Here the earlier runs may have made ids ahead of the clock (their audit rows
      // come from the snowflake generator, which borrows time when a millisecond's sequence is used up), and a new
      // generator would start inside them: wait for the clock to pass.
      await new Promise((resolve) => setTimeout(resolve, 6000));
      const broke = await other(OldBankShape);
      await new Promise((resolve) => setTimeout(resolve, 6000));
      expect(JSON.stringify(broke.json())).toContain('"ok":true');
      const repairRun = await run('--confirm-dev');
      expect(JSON.stringify(repairRun.json())).toContain('"ok":true');
      const repaired = repairRun.json() as unknown as {
        result: Result;
      };
      expect(repaired.result.created).toBe(0);
      expect(repaired.result.notes.join(' ')).toContain(
        'Account 112 is now a group.',
      );
      expect(
        (
          (await other(Inspect)).json() as unknown as {
            result: Record<string, any>;
          }
        ).result.bankTree,
      ).toEqual(rightBankTree);
      const quiet = (await run('--confirm-dev')).json() as unknown as {
        status: string;
        result: Result;
      };
      expect(quiet.status).toBe('success-noop');
      expect(quiet.result.notes.join(' ')).not.toContain('Account');

      // A tax template that is gone is made again from the chart's taxes file; nothing else changes.
      expect(
        (
          (await other(DropSalesTax)).json() as unknown as {
            result: { dropped: number };
          }
        ).result.dropped,
      ).toBe(1);
      const third = (await run('--confirm-dev')).json() as unknown as {
        result: Result;
      };
      expect(third.result.created).toBe(0);
      expect(third.result.notes.join(' ')).toContain('Thuế GTGT 10%');

      // A dry run counts and writes nothing.
      const dry = (await run('--dry-run')).json() as unknown as {
        status: string;
        result: Result;
      };
      expect(dry).toMatchObject({
        status: 'success-noop',
        result: { dryRun: true, created: 0 },
      });
    } finally {
      await config.dispose();
    }
  }, 600_000);
});
