import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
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
    },
    prices: !!levels && (levels.get('price') ?? 'edit') !== 'hidden',
  };
}
