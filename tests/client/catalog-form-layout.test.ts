import { describe, expect, it } from 'vitest';

import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config';
import { readingOrder, spanOf } from '../../client/pages/catalogs/field-layout';
import {
  CREDIT_LIMIT_SPEC,
  ITEM_DEFAULTS_SPEC,
  ITEM_TAX_SPEC,
  ITEM_TAXES_SPEC,
  MODE_ACCOUNT_SPEC,
  PAYABLE_ACCOUNTS_SPEC,
  PERIOD_CLOSED_SPEC,
  PRICE_SPEC,
  PURCHASE_TAXES_SPEC,
  RECEIVABLE_ACCOUNTS_SPEC,
  SALES_TAXES_SPEC,
  TERMS_SPEC,
} from '../../client/pages/catalogs/line-specs';

// "Làm lại 4" only changes how the boxes are laid out, never which boxes there are. These are the fields of every catalog form
// as they stood before it (the union of `form[].rows` at the commit before the change, sorted).
const BEFORE: Record<string, string[]> = {
  // uom.json `symbol`, `common_code`, `description` (catalogs.md, Đợt 2).
  // The UOM category (uom.json `uom_category`) came with the catalog masters (2026-12-01).
  uom: [
    'category',
    'code',
    'commonCode',
    'description',
    'name',
    'symbol',
    'wholeNumber',
  ],
  itemGroup: ['code', 'isGroup', 'name', 'parentItemGroup'],
  // G33 (2026-11-30): the one `address` box became the address by line and the contact (warehouse.json 132 to 195).
  // add-e4 made the warehouse a tree (parent, group); G33 the contact and address by line.
  // Kho K2u (docs/design/kho-ui.md, the warehouse drawer) added the warehouse type and its stock account.
  warehouse: [
    'account',
    'addressLine1',
    'addressLine2',
    'city',
    'code',
    'emailId',
    'isGroup',
    'mobileNo',
    'name',
    'parentWarehouse',
    'phoneNo',
    'pin',
    'state',
    'warehouseType',
  ],
  customerGroup: [
    'code',
    'defaultPriceList',
    'isGroup',
    'name',
    'parentCustomerGroup',
    'paymentTerms',
  ],
  territory: ['code', 'isGroup', 'name', 'parentTerritory'],
  // B19 (2026-11-30) added the two deferral switches and their months (item.json `enable_deferred_revenue`, `no_of_months`, and the expense pair).
  item: [
    // MH0a: the default purchase unit.
    // Yêu cầu vật tư: the days the item takes to arrive (needed day of a reorder).
    'assetCategory',
    'assetNamingSeries',
    'autoCreateAssets',
    'code',
    'defaultWarehouse',
    'description',
    'enableDeferredExpense',
    'enableDeferredRevenue',
    // K57a: the item has variants. K57c: the two inspection switches and the template of a checked item (closed with the switch).
    'hasVariants',
    'inspectionRequiredBeforeDelivery',
    'inspectionRequiredBeforePurchase',
    'isFixedAsset',
    'isGroupedAsset',
    'isPurchaseItem',
    'isSalesItem',
    'itemGroup',
    'itemType',
    'leadTimeDays',
    'name',
    'noOfMonths',
    'noOfMonthsExp',
    'note',
    'purchaseUom',
    'qualityInspectionTemplate',
    'standardPrice',
    // Bán hàng đợt 6: the tax-industry group of the item (Điều 12.2 Luật GTGT), after the item group.
    'taxIndustryGroup',
    'uom',
  ],
  priceList: ['code', 'name'],
  // add-e4 (2026-11-30): billing currency, company bank account, website, notes and the account manager.
  // The catalog masters (2026-12-01) added the industry, the language and the market segment (customer.json `industry`, `language`, `market_segment`).
  customer: [
    'accountManager',
    'address',
    'code',
    'contactName',
    'customerDetails',
    'customerGroup',
    'customerType',
    'defaultBankAccount',
    'defaultCurrency',
    'defaultPriceList',
    'email',
    'holdReason',
    'industry',
    'isFrozen',
    'language',
    'marketSegment',
    'name',
    'onHold',
    'paymentTerms',
    'phone',
    'relatedParty',
    'releaseDate',
    'taxCategory',
    'taxId',
    'territory',
    'website',
  ],
  supplierGroup: [
    'code',
    'isGroup',
    'name',
    'parentSupplierGroup',
    'paymentTerms',
  ],
  // `relatedParty` (Bên liên quan) came with the B09 notes (2026-12-10).
  // The country and the language (supplier.json `country`, `language`) came with the catalog masters (2026-12-01).
  supplier: [
    // Who to write to and ring, and the identity number of a person (dot-3 9.5).
    'address',
    'code',
    'contactPerson',
    'country',
    'defaultBankAccount',
    'defaultCurrency',
    'defaultPriceList',
    'email',
    'holdType',
    'idNumber',
    'isFrozen',
    'language',
    'name',
    'onHold',
    'paymentTerms',
    'phone',
    'relatedParty',
    'releaseDate',
    'supplierDetails',
    'supplierGroup',
    'supplierType',
    'taxCategory',
    'taxId',
    'website',
  ],
  paymentTerm: [
    'code',
    'creditDays',
    'creditMonths',
    'description',
    'discount',
    'discountType',
    'discountValidity',
    'discountValidityBasedOn',
    'dueDateBasedOn',
    'invoicePortion',
    'modeOfPayment',
    'name',
  ],
  paymentTermsTemplate: ['allocatePaymentBasedOnPaymentTerms', 'code', 'name'],
  // B17 added the account currency (account.json `account_currency`).
  // 2026-12-09 added the term data of a detail account (original term, restricted use, liability class, provision for, cash flow line).
  account: [
    'accountCurrency',
    'accountNumber',
    'accountType',
    'balanceMustBe',
    'cashFlowRole',
    'freezeAccount',
    'includeInGross',
    'isGroup',
    'liabilityClass',
    'name',
    'originalTermMonths',
    'parentAccount',
    'provisionFor',
    'reportType',
    'restrictedUse',
    'rootType',
    'taxRate',
  ],
  costCenter: ['costCenterNumber', 'isGroup', 'name', 'parentCostCenter'],
  // The five figures of earnings per share (B02-DN codes 70, 71) sit in their own group after the dates.
  fiscalYear: [
    'code',
    'dilutiveAdjustment',
    'isShortYear',
    'name',
    'potentialOrdinaryShares',
    'profitAdjustment',
    'statementBasis',
    'weightedOrdinaryShares',
    'welfareFundProvision',
    'yearEndDate',
    'yearStartDate',
  ],
  // Added by B10 (gd2-so-ky-chieu.md 1.1): period_name, start_date, end_date and exempted_role, with the auto code; `disabled` is the status.
  accountingPeriod: ['code', 'endDate', 'exemptedRole', 'name', 'startDate'],
  bank: ['code', 'name', 'swiftNumber', 'website'],
  modeOfPayment: ['code', 'modeType', 'name'],
  // B15 (2026-11-28) added the account type and subtype to the bank account form; the list is exact, so each addition is stated here.
  bankAccount: [
    'accountSubtype',
    'accountType',
    'bank',
    'bankAccountNo',
    'branchCode',
    'code',
    'companyAccount',
    // The currency of the deposit (docs/design/ngoai-te.md, decision 5).
    'currency',
    'iban',
    'isCompanyAccount',
    'isCreditCard',
    'isDefaultAccount',
    'name',
    'party',
    'partyType',
  ],
  salesTaxesAndChargesTemplate: ['code', 'isDefault', 'name', 'taxCategory'],
  purchaseTaxesAndChargesTemplate: ['code', 'isDefault', 'name', 'taxCategory'],
  itemTaxTemplate: ['code', 'name', 'vatKind'],
};

describe('Làm lại 4 leaves no box out of a catalog form', () => {
  it('has every catalog it had', () => {
    // Catalogs added later (dimensions, tax categories and rules) have their own tests; none of the old ones may go missing.
    expect(Object.keys(CATALOG_CONFIGS).sort()).toEqual(
      expect.arrayContaining(Object.keys(BEFORE).sort()),
    );
  });

  for (const [key, before] of Object.entries(BEFORE)) {
    it(`${key}: the same ${before.length} fields, in groups or folds`, () => {
      const config = CATALOG_CONFIGS[key as keyof typeof CATALOG_CONFIGS]!;
      const after = config.form.flatMap((group) => group.rows.flat()).sort();
      expect(after).toEqual(before);
      // A fold needs its title, and nothing is shown twice.
      for (const group of config.form)
        if (group.fold) expect(group.title).toBeTruthy();
      expect(new Set(after).size).toBe(after.length);
    });
  }

  it('counts the cells of every line table the same', () => {
    const counts = Object.entries({
      ITEM_DEFAULTS_SPEC,
      CREDIT_LIMIT_SPEC,
      RECEIVABLE_ACCOUNTS_SPEC,
      PAYABLE_ACCOUNTS_SPEC,
      MODE_ACCOUNT_SPEC,
      ITEM_TAXES_SPEC,
      ITEM_TAX_SPEC,
      PRICE_SPEC,
      TERMS_SPEC,
      SALES_TAXES_SPEC,
      PURCHASE_TAXES_SPEC,
      PERIOD_CLOSED_SPEC,
    }).map(([name, spec]) => [name, spec.cells.length]);
    expect(Object.fromEntries(counts)).toEqual({
      // B19 added the two holding accounts after the discount account.
      ITEM_DEFAULTS_SPEC: 9,
      CREDIT_LIMIT_SPEC: 2,
      RECEIVABLE_ACCOUNTS_SPEC: 2,
      PAYABLE_ACCOUNTS_SPEC: 2,
      MODE_ACCOUNT_SPEC: 1,
      ITEM_TAXES_SPEC: 4,
      ITEM_TAX_SPEC: 3,
      // MH0a added the unit of a price.
      PRICE_SPEC: 3,
      TERMS_SPEC: 10,
      SALES_TAXES_SPEC: 9,
      PURCHASE_TAXES_SPEC: 11,
      // closed_document.json (1.2): the document type and `closed`.
      PERIOD_CLOSED_SPEC: 2,
    });
  });
});

const field = (name: string, type: string, extra = {}) =>
  ({ name, type, title: name, ...extra }) as never;

describe('a field takes its width from its kind', () => {
  const item = CATALOG_CONFIGS.item!;
  it('names lead codes, and the code is one part', () => {
    expect(readingOrder(['code', 'name'])).toEqual(['name', 'code']);
    expect(readingOrder(['accountNumber', 'name'])).toEqual([
      'accountNumber',
      'name',
    ]);
    expect(spanOf(field('name', 'string'), item, true)).toBe(3);
    expect(spanOf(field('name', 'string'), item, false)).toBe(4);
    expect(spanOf(field('code', 'string'), item, true)).toBe(1);
  });
  it('a record link is two parts, a unit one, a sum of money two, a percent one, a switch one, a paragraph four', () => {
    expect(
      spanOf(
        field('itemGroup', 'catalog', { catalog: 'itemGroup' }),
        item,
        true,
      ),
    ).toBe(2);
    expect(
      spanOf(field('uom', 'catalog', { catalog: 'uom' }), item, true),
    ).toBe(1);
    expect(spanOf(field('standardPrice', 'decimal'), item, true)).toBe(2);
    expect(spanOf(field('isSalesItem', 'boolean'), item, true)).toBe(1);
    expect(spanOf(field('description', 'text'), item, true)).toBe(4);
  });
});
