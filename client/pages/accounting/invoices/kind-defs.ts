import { FileText, Receipt } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { CatalogKey, CatalogModuleKey } from '../../catalogs/config.js';

// Application change (perf-load, 2026-12-14): the kinds of invoice and nothing else, so the route file (which every page load
// evaluates, and which needs only the kind's name, path, icon and words) does not pull in `kinds.ts` with the line tables'
// editor, the drag-and-drop library and the data table behind it. `kinds.ts` re-exports all of this. See
// `.agents/rules/performance.md`, "Page load".

/**
 * What differs between the sales and the purchase invoice (docs/design/accounting-ui.md 5, docs/design/accounting-fields/
 * hoa-don.md), and what the two share: the form's groups, the rules that show, require or lock a cell (`depends_on`,
 * `mandatory_depends_on`, `read_only_depends_on`) and the layout of the four line tables. The kind is the only thing the rest
 * of the screen asks about.
 */

export type InvoiceKindKey = 'sales' | 'purchase';

export interface InvoiceKind {
  readonly key: InvoiceKindKey;
  /** The document type's key: the API path and the permission's resource. */
  readonly type: 'salesInvoice' | 'purchaseInvoice';
  /** The module whose menu holds the list (docs/design/accounting-ui.md 9). */
  readonly module: CatalogModuleKey;
  readonly icon: LucideIcon;
  /** The route of the list; `<routeName>New` and `<routeName>Record` are its children. */
  readonly routeName: string;
  readonly path: string;
  /** The translation namespace of the screen's own words: `accountingInvoice.<key>`. */
  readonly copy: string;
  /** The party's field, its catalog and the field that holds its snapshot name. */
  readonly party: 'customer' | 'supplier';
  readonly partyCatalog: CatalogKey;
  readonly partyName: 'customerName' | 'supplierName';
  /** The receivable or payable account field. */
  readonly accountField: 'debitTo' | 'creditTo';
  readonly accountType: 'receivable' | 'payable';
  /** The tax template field's catalog. */
  readonly taxCatalog: CatalogKey;
  readonly priceListField: 'sellingPriceList' | 'buyingPriceList';
  /** The row's own account (income, expense). */
  readonly itemAccount: 'incomeAccount' | 'expenseAccount';
  readonly partyGroupField: 'customerGroup' | 'supplierGroup';
  /** The words after "return" in the kind picker: the kinds of invoice this one can be. */
  readonly forms: readonly ('regular' | 'return' | 'debitNote')[];
  /** The advance's payment type that pays this invoice. */
  readonly spec: 'sales' | 'purchase';
}

export const INVOICE_KINDS: Readonly<Record<InvoiceKindKey, InvoiceKind>> = {
  sales: {
    key: 'sales',
    type: 'salesInvoice',
    module: 'sales',
    icon: Receipt,
    routeName: 'salesInvoices',
    path: '/sales-invoices',
    copy: 'accountingInvoice.sales',
    party: 'customer',
    partyCatalog: 'customer',
    partyName: 'customerName',
    accountField: 'debitTo',
    accountType: 'receivable',
    taxCatalog: 'salesTaxesAndChargesTemplate',
    priceListField: 'sellingPriceList',
    itemAccount: 'incomeAccount',
    partyGroupField: 'customerGroup',
    forms: ['regular', 'return', 'debitNote'],
    spec: 'sales',
  },
  purchase: {
    key: 'purchase',
    type: 'purchaseInvoice',
    module: 'purchasing',
    icon: FileText,
    routeName: 'purchaseInvoices',
    path: '/purchase-invoices',
    copy: 'accountingInvoice.purchase',
    party: 'supplier',
    partyCatalog: 'supplier',
    partyName: 'supplierName',
    accountField: 'creditTo',
    accountType: 'payable',
    taxCatalog: 'purchaseTaxesAndChargesTemplate',
    priceListField: 'buyingPriceList',
    itemAccount: 'expenseAccount',
    partyGroupField: 'supplierGroup',
    forms: ['regular', 'return'],
    spec: 'purchase',
  },
};

export function kindOfType(type: string): InvoiceKind | undefined {
  return Object.values(INVOICE_KINDS).find((kind) => kind.type === type);
}
