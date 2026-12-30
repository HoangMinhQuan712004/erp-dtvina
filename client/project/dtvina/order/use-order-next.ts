import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { ISSUE_KEY } from '../slip-paths.js';
import { nextPath, type OrderNext, type WorkNext } from './model.js';

const OPEN: readonly unknown[] = ['approved', 'active', 'completed'];

/** Every paper that moves an order on, so what the screens say follows it. */
export const SCOPES = [
  'documents/salesOrder',
  'documents/workOrder',
  'documents/jobCard',
  'documents/manufactureEntry',
  'documents/manufactureTransfer',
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

const TO_MAKE: readonly unknown[] = ['approved', 'active'];

/**
 * What a confirmed work order waits for; nothing for a draft, a finished one, or in the core's edition, and null when it could not be
 * read: the page then goes on without it.
 */
export function useWorkNext(
  id: string,
  status: unknown,
): WorkNext | null | undefined {
  const ours = useFeatureOff('dtvPapers');
  const active = ours && id !== '' && TO_MAKE.includes(status);
  const read = useListData<{ data: WorkNext }>(
    `dtv/workOrders/${encodeURIComponent(id)}/next`,
    { active, keepPreviousData: true, scopes: SCOPES },
  );
  if (!active) return undefined;
  return read.data?.data ?? (read.error === undefined ? undefined : null);
}

export const waitsFor = (status: unknown): boolean => TO_MAKE.includes(status);
