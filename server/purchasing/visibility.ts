import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { ReportAccess, ScopeKey } from './buying-reports.js';
import type { Visible } from './payables.js';

/** The invoices and receipts a person may read, and whether they see the price of receipts. */
export async function payableAccess(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
): Promise<{ visible: Visible; prices: boolean }> {
  const of = async (key: string): Promise<ReadonlySet<string> | true> => {
    const type = registry.get(key);
    if (!type) return new Set();
    const scope = await documents.roleScope(caller, type, 'view');
    if (scope === false) return new Set();
    if (scope === true) return true;
    const found = await documents.list(caller, key, {}, { idsOnly: true });
    return new Set(found.items.map((item) => String(item.id)));
  };
  const receipt = registry.get('purchaseReceipt');
  const levels = receipt
    ? await documents.groupLevels(caller, receipt)
    : undefined;
  return {
    visible: {
      purchaseInvoice: await of('purchaseInvoice'),
      purchaseReceipt: await of('purchaseReceipt'),
      landedCostVoucher: await of('landedCostVoucher'),
    },
    prices: !!levels && (levels.get('cost') ?? 'edit') !== 'hidden',
  };
}

const REPORT_TYPES = [
  'purchaseOrder',
  'materialRequest',
  'supplierQuotation',
  'purchaseInvoice',
  'purchaseReceipt',
  'landedCostVoucher',
] as const;

/**
 * What the buying reports read for a person: of each type the records their view scope reaches (none for a type they may not
 * view at all) and whether they hold its "Giá" group (`price`, shown unless a role hides it).
 */
export async function reportAccess(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
): Promise<ReportAccess> {
  const visible = {} as Record<ScopeKey, ReadonlySet<string> | true>;
  const prices = {} as Record<ScopeKey, boolean>;
  for (const key of REPORT_TYPES) {
    const type = registry.get(key);
    if (!type) {
      visible[key] = new Set();
      prices[key] = false;
      continue;
    }
    const scope = await documents.roleScope(caller, type, 'view');
    if (scope === false) visible[key] = new Set();
    else if (scope === true) visible[key] = true;
    else {
      const found = await documents.list(caller, key, {}, { idsOnly: true });
      visible[key] = new Set(found.items.map((item) => String(item.id)));
    }
    const levels = await documents.groupLevels(caller, type);
    // An invoice has no price group of its own: the price level of receipts decides, as on the debts screen.
    prices[key] = type.fieldGroups.some((group) => group.key === 'cost')
      ? (levels.get('cost') ?? 'edit') !== 'hidden'
      : true;
  }
  if (
    !registry.get('purchaseInvoice')?.fieldGroups.some((g) => g.key === 'cost')
  )
    prices.purchaseInvoice = prices.purchaseReceipt;
  return { visible, prices };
}

/**
 * Whether the person buys: they make purchase documents (the level "Làm" of Mua hàng). With the buying price they read
 * what was bought from a supplier on its page, without the reports (owner, 2026-12-23).
 */
export async function makesPurchases(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
): Promise<boolean> {
  for (const key of ['purchaseOrder', 'purchaseReceipt', 'purchaseInvoice']) {
    const type = registry.get(key);
    if (type && (await documents.roleScope(caller, type, 'create')) !== false)
      return true;
  }
  return false;
}
