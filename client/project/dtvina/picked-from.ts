import { underTest } from '../../../server/features/project.js';
import { ISSUE_KEY, RECEIPT_KEY } from './slip-paths.js';

/**
 * The core's forms of money list customers and suppliers as a field of the invoice, which is closed here and answers nobody: the
 * same field of the slip lists them, for whoever may see slips (`client/components/catalog-picker.tsx`).
 */
const FROM_SLIPS: Readonly<Record<string, string | undefined>> = {
  'documents/salesInvoice/options/customer': `documents/${ISSUE_KEY}/options/customerId`,
  'documents/purchaseInvoice/options/supplier': `documents/${RECEIPT_KEY}/options/supplierId`,
};

export const pickedFrom = (source: string): string =>
  underTest ? source : (FROM_SLIPS[source] ?? source);
