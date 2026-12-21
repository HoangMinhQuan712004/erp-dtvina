// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { WELCOME_PAGES } from '../../server/accounting/home-people.js';
import { closedBy } from '../../server/features/closed.js';
import {
  hiddenFromRoleTable,
  shownSubsystem,
} from '../../server/features/subsystem.js';

/**
 * What a project without Kế toán must not show in the lists that group by subsystem, in the role table, on a party's form and on the
 * home page (docs/design/tat-phan-he.md, .agents/rules/features.md, "Cài đặt đầu tiên khi Kế toán bị trần đóng").
 */
describe('without Kế toán', () => {
  const books = closedBy(['accounting']);

  it('lists the types that stay open under the module that uses them, never under Kế toán', () => {
    const shown = (type: string) => shownSubsystem(type, 'accounting', books);
    expect(shown('salesInvoice')).toBe('sales');
    expect(shown('paymentRequest')).toBe('sales');
    expect(shown('purchaseInvoice')).toBe('purchasing');
    expect(shown('asset')).toBe('fixedAssets');
    expect(shown('assetMovement')).toBe('fixedAssets');
    // A payment belongs to none of them: it goes under the first module that is on.
    expect(shown('paymentEntry')).toBe('purchasing');
    expect(shownSubsystem('paymentEntry', 'accounting', closedBy(['accounting', 'purchasing']))).toBe('stock');
    // Another subsystem's types, and every type while the books are on, keep their group.
    expect(shownSubsystem('item', 'stock', books)).toBe('stock');
    expect(shownSubsystem('paymentEntry', 'accounting', closedBy([]))).toBe('accounting');
    // A module that is off does not take them.
    expect(shownSubsystem('salesInvoice', 'accounting', closedBy(['accounting', 'sales']))).toBe('purchasing');
  });

  it('leaves the bank objects and the currency list out of the role table, and only while they are closed', () => {
    for (const type of ['bank', 'bankAccount', 'bankAccountType', 'bankAccountSubtype'])
      expect([type, hiddenFromRoleTable(type, books)]).toEqual([type, true]);
    expect(hiddenFromRoleTable('bankAccount', closedBy([]))).toBe(false);
    // The tax templates stay: the invoice of Mua hàng and Bán hàng carries them.
    expect(hiddenFromRoleTable('salesTaxesAndChargesTemplate', books)).toBe(false);
    expect(hiddenFromRoleTable('currency', closedBy(['foreignCurrency']))).toBe(true);
    expect(hiddenFromRoleTable('currency', closedBy([]))).toBe(false);
  });

  it('hides the company bank account of a customer and a supplier', () => {
    expect(books.hiddenFields.customer?.fields).toContain('defaultBankAccount');
    expect(books.hiddenFields.supplier?.fields).toContain('defaultBankAccount');
    expect(closedBy([]).hiddenFields.customer).toBeUndefined();
  });

  it('gives Sản xuất a card of its own on the home page', () => {
    expect(WELCOME_PAGES.manufacturing).toEqual(
      expect.arrayContaining(['workOrder', 'jobCard', 'bom']),
    );
  });
});
