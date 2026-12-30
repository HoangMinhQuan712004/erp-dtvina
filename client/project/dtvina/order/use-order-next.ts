import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { ISSUE_KEY } from '../slip-paths.js';
import { nextPath, type OrderNext } from './model.js';

const OPEN: readonly unknown[] = ['approved', 'active', 'completed'];

/** Every paper that moves an order on, so what the screen says follows it. */
const SCOPES = [
  'documents/salesOrder',
  'documents/workOrder',
  'documents/jobCard',
  'documents/manufactureEntry',
  'documents/materialRequest',
  'documents/purchaseOrder',
  'documents/dtvGoodsReceipt',
  `documents/${ISSUE_KEY}`,
  'documents/paymentEntry',
] as const;

/** What the order waits for, for the screen of an order; nothing for any other paper, a draft, or in the core's edition. */
export function useOrderNext(
  type: string,
  id: string,
  status: unknown,
): { readonly next: OrderNext | undefined; readonly failed: boolean } {
  const ours = useFeatureOff('dtvPapers');
  const active = ours && type === 'salesOrder' && OPEN.includes(status);
  const read = useListData<{ data: OrderNext }>(nextPath(id), {
    active,
    keepPreviousData: true,
    scopes: SCOPES,
  });
  return {
    next: active ? read.data?.data : undefined,
    failed: active && read.error !== undefined,
  };
}
