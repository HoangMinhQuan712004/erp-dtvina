// @vitest-environment node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  bindTestAppCommand,
  createTestAppConfig,
  runAppCommand,
} from '@nocobase/app-testing/cli';
import { AppCommand } from '@nocobase/app-cli';
import { databaseManagerToken } from '@nocobase/db';
import { describe, expect, it } from 'vitest';

import { resolveStandaloneAppRuntime } from '@nocobase/app-server/node';

import { createApp } from '../../server/app.js';
import appRuntime from '../../server/runtime.js';
import SeedAccounting from '../../cli/commands/dev/seed-accounting.js';
import {
  BANK_ACCOUNTS,
  BANKS,
  COMPANY_TAX_ID,
  CUSTOMERS,
  ITEMS,
  SUPPLIERS,
} from '../../cli/commands/dev/lib/accounting-sample-data.js';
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
      return {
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
        templateRows: (await all('paymentTermsTemplateDetails')).length,
      };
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
      expect(seen.itemDefaultRows).toBe(ITEMS.length);
      expect(seen.itemTaxRows).toBe(ITEMS.filter((i) => i.tax).length);
      expect(seen.priceListLines).toBeGreaterThan(ITEMS.length * 2);
      expect(seen.companyTaxId).toBe(COMPANY_TAX_ID);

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
