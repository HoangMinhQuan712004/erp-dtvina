import { useMemo } from 'react';

import { useListData } from '#hooks/use-list-data';

/** A row of the stock ledger (`GET /api/stock/<kind>/:id/ledger`) or of a draft's preview (`.../preview`, rows with names). */
export interface LedgerRow {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly batchNo?: string | null;
  readonly uomName?: string | null;
  /** The batch's card and the day it expires. */
  readonly batchId?: string | null;
  readonly expiryDate?: string | null;
  readonly actualQty: number;
  readonly stockValueDifference: number;
  readonly valuationRate: number;
  readonly qtyAfterTransaction: number;
  readonly isCancelled?: boolean;
}

export interface Refusal {
  readonly reason: string;
  readonly message?: string;
  readonly field?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** `papers/<type>`: a paper of a work order, confirmed only. */
export type LedgerKind =
  | 'entries'
  | 'reconciliations'
  | 'receipts'
  | 'landed'
  | 'deliveries'
  | `papers/${string}`;

/** The rows of a voucher's stock ledger (or its draft's preview): one read, shared by the tab and its count. */
export function useStockLedgerRows(
  kind: LedgerKind,
  recordId: string,
  status: string,
  version: number,
  active = true,
): {
  readonly rows: readonly LedgerRow[];
  readonly ready: boolean;
  readonly error: boolean;
  /** A draft the posting would refuse: why (the reason code of the refusal). */
  readonly refused: string | undefined;
  /** The whole refusal: its reason, the line field it points at and the facts it carries (the item, the warehouse, the day). */
  readonly refusal: Refusal | undefined;
} {
  // A goods receipt has no preview of a draft: its tab reads the ledger only once it is confirmed.
  const base = kind.startsWith('papers/')
    ? `manufacturing/${kind}`
    : kind === 'receipts'
      ? 'purchasing/receipts'
      : kind === 'deliveries'
        ? 'sales/deliveryNotes'
        : kind === 'landed'
        ? 'purchasing/landedCosts'
        : `stock/${kind}`;
  const path = `${base}/${encodeURIComponent(recordId)}/${status === 'draft' ? 'preview' : 'ledger'}?v=${version}`;
  const read = useListData<{
    data: { rows: readonly LedgerRow[]; refused?: Refusal };
  }>(path, {
    scopes: [
      kind.startsWith('papers/')
        ? `documents/${kind.slice('papers/'.length)}`
        : `documents/${kind === 'entries' ? 'stockEntry' : kind === 'receipts' ? 'purchaseReceipt' : kind === 'deliveries' ? 'deliveryNote' : kind === 'landed' ? 'landedCostVoucher' : 'stockReconciliation'}`,
    ],
    active,
  });
  const rows = useMemo(() => read.data?.data.rows ?? [], [read.data]);
  return {
    rows,
    ready: read.data !== undefined,
    error: Boolean(read.error),
    refused: read.data?.data.refused?.reason,
    refusal: read.data?.data.refused,
  };
}
