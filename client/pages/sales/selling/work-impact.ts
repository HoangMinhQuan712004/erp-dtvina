/** What a change of a sales order does to its work orders, as the server says it, and who is told after. */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState } from 'react';

import { operationKey } from '#lib/server-clock';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';

export type LineAction = 'reduce' | 'keep' | 'stop' | 'add' | 'later';

export interface WorkOrderImpact {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly owner: { readonly id: string; readonly name: string } | null;
  readonly qty: number;
  /** Received into the finished goods warehouse. */
  readonly made: number;
  /** Passed an operation, not received yet. */
  readonly wip?: { readonly qty: number; readonly step: number };
  /** Materials are on the shop floor. */
  readonly issued?: boolean;
  readonly floor: number;
  readonly allowed: boolean;
  /** It makes other goods too. */
  readonly shared?: boolean;
}

export interface OrderImpact {
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemName: string;
    readonly from: number;
    readonly to: number;
    readonly workOrders: readonly WorkOrderImpact[];
  }[];
  readonly requests: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly draft: boolean;
  readonly locked?: boolean;
    readonly rows: readonly {
      readonly itemName: string;
      readonly uom: string;
      readonly from: number;
      readonly to: number;
    }[];
  }[];
}

export interface WorkAnswer {
  readonly lines: readonly {
    readonly lineId: string;
    readonly action: LineAction;
  }[];
  /** Cancel and close: what happens to every work order. */
  readonly work: 'stop' | 'keep';
  readonly requests: readonly string[];
  readonly reason: string;
}

/** Tells the owners of the work orders by a comment that names them; a refusal to comment changes nothing. */
export function useTellOwners(): (
  impact: OrderImpact,
  number: string,
) => Promise<void> {
  const api = useApiClient();
  const { t } = useTranslation();
  return async (impact, number) => {
    for (const line of impact.lines)
      for (const order of line.workOrders) {
        if (!order.owner) continue;
        const body = String(
          t('shortForms.orderWork.told', {
            number,
            item: line.itemName,
            name: order.owner.name,
          }),
        );
        await api
          .request({
            path: `documents/workOrder/records/${encodeURIComponent(order.id)}/comments`,
            method: 'POST',
            json: { body, mentions: [order.owner.id] },
            headers: { 'Idempotency-Key': operationKey() },
          })
          .catch(() => undefined);
      }
  };
}

/**
 * The work orders cancelling or closing the order would leave behind; undefined while there are none, or with the person
 * not allowed to take the step, so the ordinary step runs.
 */
export function useEndImpact(
  orderId: string | undefined,
  status: string,
): OrderImpact | undefined {
  const api = useApiClient();
  const off = useFeatureOff('manufacturing');
  // Cancelling and closing are the right to confirm the order: without it nothing is asked.
  const may = useDocumentCan('salesOrder', 'submit').can;
  const [held, setHeld] = useState<{ key: string; impact: OrderImpact }>();
  const key =
    may &&
    !off &&
    orderId &&
    ['approved', 'active', 'paused', 'completed'].includes(status)
      ? `${orderId}:${status}`
      : undefined;
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    api
      .request<{ data: OrderImpact }>({
        path: `sales/orders/${encodeURIComponent(orderId!)}/workImpact`,
        method: 'POST',
        json: {},
        signal: controller.signal,
      })
      .then((answer) => setHeld({ key, impact: answer.data }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [api, key, orderId]);
  return held && held.key === key && held.impact.lines.length
    ? held.impact
    : undefined;
}
