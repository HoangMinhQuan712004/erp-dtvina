import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

import { useDataChange } from '#hooks/use-data-changes';

export interface DebtLine {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly date: string | null;
  /** The goods of a receipt, or the orders a payment ahead is for. */
  readonly detail: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly amount: number | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

export interface Overview {
  readonly payee: {
    readonly bank: string | null;
    readonly accountNo: string;
  } | null;
  readonly debts: {
    readonly currency: string;
    readonly invoices: readonly DebtLine[];
    readonly receipts: readonly DebtLine[];
    readonly advances: readonly DebtLine[];
    readonly summary: {
      readonly debt: number;
      readonly unbilled: number | null;
      readonly prepaid: number;
      /** The part of `prepaid` the supplier owes for goods returned. */
      readonly returned: number;
      readonly net: number | null;
    };
  } | null;
  /** Whether the tab "Hàng mua" is for this person, and whether its rows open the report behind it. */
  readonly history: boolean;
  readonly historyLinks: boolean;
  readonly counts: {
    readonly debts: number | null;
    readonly items: number;
    readonly documents: number;
  };
  readonly documents: {
    readonly purchaseOrder: number;
    readonly purchaseReceipt: number;
    readonly purchaseInvoice: number;
    readonly paymentEntry: number;
  };
}

interface State {
  readonly data?: Overview;
  readonly failed?: boolean;
}

// The head, the side column and the tab of one supplier ask at the same moment: one request answers them all.
const asked = new Map<string, Promise<Overview>>();

export function useSupplierOverview(id: string | undefined): State {
  const api = useApiClient();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<State & { readonly id?: string }>({});
  useDataChange(
    [
      'documents/purchaseInvoice',
      'documents/purchaseReceipt',
      'documents/paymentEntry',
    ],
    useCallback(() => setAttempt((count) => count + 1), []),
  );
  useEffect(() => {
    if (!id) return;
    let live = true;
    const key = `${id}|${attempt}`;
    let request = asked.get(key);
    if (!request) {
      request = api
        .request<{ data: Overview }>({
          path: `purchasing/suppliers/${encodeURIComponent(id)}/overview`,
        })
        .then((answer) => answer.data)
        .finally(() => asked.delete(key));
      asked.set(key, request);
    }
    request
      .then((data) => {
        if (live) setResult({ id, data });
      })
      .catch(() => {
        if (live) setResult({ id, failed: true });
      });
    return () => {
      live = false;
    };
  }, [api, id, attempt]);
  return result.id === id ? result : {};
}
