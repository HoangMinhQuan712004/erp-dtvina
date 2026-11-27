import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-setup-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const CATALOGS = ['accounts', 'costCenters', 'fiscalYears'] as const;

// The Kế toán setup (accounting-plan.md, B2): three catalog tables with their indexes, and the two single rows, the company and
// Accounts Settings, with the defaults of ERPNext's accounts_settings.json. `down` takes everything away again.
describeMigration('202611271000_accounting_setup', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const table of CATALOGS) {
      for (const field of [
        'code',
        'active',
        'name',
        'searchText',
        'createdAt',
        'updatedAt',
      ])
        await expectCollection(table).toHaveField(field);
      await expectCollection(table).toHaveIndex(['createdAt', 'id']);
      await expectCollection(table).toHaveIndex(['code'], { unique: true });
      await expectCollection(table).toHaveIndex(['name']);
    }
    for (const table of ['accounts', 'costCenters'] as const)
      for (const field of ['isGroup', 'lft', 'rgt', 'oldParent'])
        await expectCollection(table).toHaveField(field);
    await expectCollection('accounts').toHaveField('accountNumber', {
      nullable: true,
    });
    await expectCollection('accounts').toHaveIndex(['accountNumber'], {
      unique: true,
    });
    for (const field of [
      'parentAccount',
      'rootType',
      'reportType',
      'accountType',
      'freezeAccount',
      'balanceMustBe',
    ])
      await expectCollection('accounts').toHaveIndex([field]);
    await expectCollection('accounts').toHaveIndex(['lft', 'rgt']);
    await expectCollection('costCenters').toHaveIndex(['parentCostCenter']);
    await expectCollection('fiscalYears').toHaveIndex(['name'], {
      unique: true,
    });
    await expectCollection('fiscalYears').toHaveIndex(['yearStartDate']);
    await expectCollection('fiscalYears').toHaveIndex(['yearEndDate']);

    // The company: one row, in VND, with ERPNext's default for reconciliation.
    const company = await connection.query
      .selectFrom('companies')
      .selectAll()
      .execute<Record<string, unknown>>();
    expect(company).toHaveLength(1);
    expect(company[0]).toMatchObject({
      id: 'main',
      defaultCurrency: 'VND',
      reconciliationTakesEffectOn: 'oldestOfInvoiceOrAdvance',
    });
    for (const field of [
      'companyName',
      'taxId',
      'createChartOfAccountsBasedOn',
      'chartOfAccounts',
      'defaultBankAccount',
      'defaultCashAccount',
      'defaultReceivableAccount',
      'roundOffAccount',
      'writeOffAccount',
      'bankChargesAccount',
      'defaultPayableAccount',
      'defaultIncomeAccount',
      'defaultDiscountAccount',
      'defaultAdvanceReceivedAccount',
      'defaultAdvancePaidAccount',
      'roundOffForOpening',
      'roundOffCostCenter',
      'costCenter',
      'creditLimit',
      'paymentTerms',
      'bookAdvancePaymentsInSeparatePartyAccount',
      'reconcileOnAdvancePaymentDate',
      'reconciliationTakesEffectOn',
      'accountsFrozenTillDate',
      'roleAllowedForFrozenEntries',
    ])
      await expectCollection('companies').toHaveField(field);

    // Accounts Settings: one row with the defaults of accounts_settings.json.
    const settings = await connection.query
      .selectFrom('accountSettings')
      .selectAll()
      .execute<Record<string, unknown>>();
    expect(settings).toHaveLength(1);
    const on = (value: unknown) => value === true || value === 1;
    expect(settings[0]!.id).toBe('main');
    for (const field of [
      'unlinkPaymentOnCancellationOfInvoice',
      'addTaxesFromItemTaxTemplate',
      'showBalanceInCoa',
      'confirmBeforeResettingPostingDate',
    ])
      expect([field, on(settings[0]![field])]).toEqual([field, true]);
    for (const field of [
      'checkSupplierInvoiceUniqueness',
      'enableOverdueBillingThreshold',
      'bookTaxDiscountLoss',
      'mergeSimilarAccountHeads',
      'roundRowWiseTax',
      'ignoreIsOpeningCheckForReporting',
      'addTaxesFromTaxesAndChargesTemplate',
      'enableDiscountsAndMargin',
      'previewMode',
    ])
      expect([field, on(settings[0]![field])]).toEqual([field, false]);
    expect(settings[0]).toMatchObject({
      defaultAgeingRange: '30, 60, 90, 120',
      generalLedgerRemarksLength: 0,
      receivablePayableRemarksLength: 0,
    });
  },
  down: async ({ expectCollection }) => {
    for (const table of [...CATALOGS, 'companies', 'accountSettings'])
      await expectCollection(table).not.toExist();
  },
});
