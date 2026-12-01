import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-dimension-columns-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();

/** Every table that carried the five fixed columns (ERPNext's `accounting_dimension_doctypes` as far as this application has them). */
const TABLES = [
  'glEntries',
  'paymentLedgerEntries',
  'accountClosingBalances',
  'salesInvoices',
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'purchaseInvoices',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'paymentEntries',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'journalEntryAccounts',
  'openingInvoiceRuns',
  'assets',
  'budgets',
] as const;

// Accounting dimensions without fixed slots (docs/design/accounting-completion-plan.md, log 2026-12-01): each dimension that held a
// slot keeps its values in a column of its own name, the five fixed columns and `slot` go, and `down` puts everything back (the first
// five dimensions by creation take slots 1 to 5 again).
describeMigration('202612010400_accounting_dimension_columns', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('accountingDimensions')
      .values([
        {
          id: 'dim-a',
          name: 'Phòng ban',
          documentType: 'uom',
          slot: 1,
          active: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'dim-b',
          name: 'Khu vực',
          documentType: 'warehouse',
          slot: 2,
          active: true,
          createdAt: new Date(now.getTime() + 1000),
          updatedAt: now,
        },
      ])
      .execute();
    await connection.query
      .insertInto('accountingDimensionFilters')
      .values({
        id: 'filter-a',
        name: 'filter',
        accountingDimension: 'dim-a',
        fieldname: 'dimension1',
        allowOrRestrict: 'allow',
        applyRestrictionOnValues: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    await connection.query
      .insertInto('openingInvoiceRuns')
      .values({
        id: 'run-a',
        ownerId: 'owner',
        invoiceType: 'sales',
        status: 'done',
        total: 1,
        done: 1,
        failed: 0,
        attempts: 0,
        createdAt: now,
        updatedAt: now,
        dimension1: 'value-one',
        dimension2: 'value-two',
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    const dimensions = await connection.query
      .selectFrom('accountingDimensions')
      .select(['id', 'fieldname'])
      .execute<{ id: string; fieldname: string }>();
    expect(
      Object.fromEntries(dimensions.map((row) => [row.id, row.fieldname])),
    ).toMatchObject({ 'dim-a': 'phongban', 'dim-b': 'khuvuc' });
    await expectCollection('accountingDimensions').not.toHaveField('slot');
    await expectCollection('accountingDimensions').toHaveIndex(['fieldname']);
    for (const table of TABLES) {
      await expectCollection(table).toHaveField('phongban', { nullable: true });
      await expectCollection(table).toHaveField('khuvuc', { nullable: true });
      for (const fixed of [
        'dimension1',
        'dimension2',
        'dimension3',
        'dimension4',
        'dimension5',
      ])
        await expectCollection(table).not.toHaveField(fixed);
    }
    // The values moved into the columns of their dimension, and what named the slot now names the column.
    const run = await connection.query
      .selectFrom('openingInvoiceRuns')
      .select(['phongban', 'khuvuc'])
      .where('id', '=', 'run-a')
      .executeTakeFirst<{ phongban: unknown; khuvuc: unknown }>();
    expect(run).toMatchObject({ phongban: 'value-one', khuvuc: 'value-two' });
    const filter = await connection.query
      .selectFrom('accountingDimensionFilters')
      .select(['fieldname'])
      .where('id', '=', 'filter-a')
      .executeTakeFirst<{ fieldname: string }>();
    expect(filter?.fieldname).toBe('phongban');
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('accountingDimensions').toHaveField('slot');
    await expectCollection('accountingDimensions').not.toHaveField('fieldname');
    for (const table of TABLES) {
      for (const fixed of [
        'dimension1',
        'dimension2',
        'dimension3',
        'dimension4',
        'dimension5',
      ])
        await expectCollection(table).toHaveField(fixed, { nullable: true });
      await expectCollection(table).not.toHaveField('phongban');
      await expectCollection(table).not.toHaveField('khuvuc');
    }
    const slots = await connection.query
      .selectFrom('accountingDimensions')
      .select(['id', 'slot'])
      .execute<{ id: string; slot: number }>();
    expect(
      Object.fromEntries(slots.map((row) => [row.id, Number(row.slot)])),
    ).toMatchObject({ 'dim-a': 1, 'dim-b': 2 });
    const run = await connection.query
      .selectFrom('openingInvoiceRuns')
      .select(['dimension1', 'dimension2'])
      .where('id', '=', 'run-a')
      .executeTakeFirst<{ dimension1: unknown; dimension2: unknown }>();
    expect(run).toMatchObject({
      dimension1: 'value-one',
      dimension2: 'value-two',
    });
    const filter = await connection.query
      .selectFrom('accountingDimensionFilters')
      .select(['fieldname'])
      .where('id', '=', 'filter-a')
      .executeTakeFirst<{ fieldname: string }>();
    expect(filter?.fieldname).toBe('dimension1');
  },
});
