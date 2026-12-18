import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

import type { Outstanding } from './calc.js';

/** A buying cost typed by hand and still owed (`GET accounting/paymentCostDebts`). */
interface CostDebt {
  readonly type: 'buyingCharge' | 'landedCostVoucher';
  readonly id: string;
  readonly number: string | null;
  readonly account: string;
  readonly currency: string | null;
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly total: number;
  readonly outstanding: number;
}

async function costDebts(
  api: ReturnType<typeof useApiClient>,
  supplier: string,
  all: boolean,
): Promise<readonly CostDebt[]> {
  try {
    const answer = await api.request<{
      data: { items: readonly CostDebt[] };
    }>({
      path: 'accounting/paymentCostDebts',
      query: { supplier, ...(all ? { all: 'true' } : {}) },
    });
    return answer.data.items;
  } catch {
    // The invoices are still offered to someone who may not read the cost debts.
    return [];
  }
}

/** The dialog's own filters on a cost debt; it carries no cost centre. */
function wanted(debt: CostDebt, filter: OutstandingFilter): boolean {
  const within = (value: string | null, from?: string, to?: string) =>
    (!from || String(value) >= from) && (!to || String(value) <= to);
  const above = Number(filter.above || NaN);
  const below = Number(filter.below || NaN);
  return (
    !filter.costCenter &&
    within(debt.postingDate, filter.from, filter.to) &&
    within(debt.dueDate, filter.dueFrom, filter.dueTo) &&
    (!Number.isFinite(above) || debt.outstanding > above) &&
    (!Number.isFinite(below) || debt.outstanding < below)
  );
}

/**
 * The invoices a party still owes or is owed, for the payment's box "Lấy chứng từ còn nợ" (docs/design/accounting-ui.md 6):
 * the approved invoices of the party whose outstanding amount is not 0, oldest due first. A return (a credit note) has a
 * negative amount owed and is a document to settle too. Read from the invoice type's own list, so it is the viewer's view of
 * them: the server still reads the amounts again when the payment is saved and approved. A supplier's buying costs typed by
 * hand and still owed follow them.
 */

export interface OutstandingFilter {
  readonly from?: string;
  readonly to?: string;
  readonly dueFrom?: string;
  readonly dueTo?: string;
  /** The amount owed is greater than this. */
  readonly above?: string;
  /** The amount owed is less than this. */
  readonly below?: string;
  /** Only the documents of this cost centre (ERPNext's dimension filter of the same dialog). */
  readonly costCenter?: string;
}

export const invoiceTypeOf = (
  partyType: string,
): 'salesInvoice' | 'purchaseInvoice' =>
  partyType === 'supplier' ? 'purchaseInvoice' : 'salesInvoice';

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

export function useOutstandingLoader(): (input: {
  readonly partyType: string;
  readonly party: string;
  readonly filter: OutstandingFilter;
}) => Promise<readonly Outstanding[]> {
  const api = useApiClient();
  return useCallback(
    async ({ partyType, party, filter }) => {
      const type = invoiceTypeOf(partyType);
      const conditions: { field: string; op: string; value: unknown }[] = [
        {
          field: partyType === 'supplier' ? 'supplier' : 'customer',
          op: 'eq',
          value: party,
        },
        { field: 'status', op: 'eq', value: 'approved' },
        { field: 'outstandingAmount', op: 'ne', value: 0 },
      ];
      const add = (field: string, op: string, value: string | undefined) => {
        if (value) conditions.push({ field, op, value });
      };
      add('postingDate', 'gte', filter.from);
      add('postingDate', 'lte', filter.to);
      add('dueDate', 'gte', filter.dueFrom);
      add('dueDate', 'lte', filter.dueTo);
      if (filter.costCenter)
        conditions.push({
          field: 'costCenter',
          op: 'eq',
          value: filter.costCenter,
        });
      if (filter.above && Number.isFinite(Number(filter.above)))
        conditions.push({
          field: 'outstandingAmount',
          op: 'gt',
          value: Number(filter.above),
        });
      if (filter.below && Number.isFinite(Number(filter.below)))
        conditions.push({
          field: 'outstandingAmount',
          op: 'lt',
          value: Number(filter.below),
        });
      const answer = await api.request<{
        data: { items: readonly Record<string, unknown>[] };
      }>({
        path: `documents/${type}/records`,
        query: {
          filter: JSON.stringify(conditions),
          sort: 'dueDate',
          limit: '200',
        },
      });
      const costs =
        partyType === 'supplier'
          ? (await costDebts(api, party, false)).filter((debt) =>
              wanted(debt, filter),
            )
          : [];
      const invoices = answer.data.items.map((record): Outstanding => ({
        type,
        id: text(record.id),
        number: text(record.number),
        dueDate: text(record.dueDate) || null,
        postingDate: text(record.postingDate) || null,
        total:
          Number(text(record.roundedTotal) || '0') ||
          Number(text(record.grandTotal) || '0'),
        outstanding: Number(text(record.outstandingAmount) || '0'),
        billNo: text(record.billNo),
        account: text(record.debitTo) || text(record.creditTo),
        currency: text(record.partyAccountCurrency) || text(record.currency),
        isReturn: record.isReturn === true,
      }));
      return [
        ...invoices,
        ...costs.map((debt): Outstanding => ({
          type: debt.type,
          id: debt.id,
          number: debt.number ?? '',
          dueDate: debt.dueDate,
          postingDate: debt.postingDate,
          total: debt.total,
          outstanding: debt.outstanding,
          billNo: '',
          account: debt.account,
          currency: debt.currency ?? '',
          isReturn: false,
        })),
      ].sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    },
    [api],
  );
}

// ---- The documents a payment already allocates to ------------------------------------------------------------------------

/** What the allocation rows of a payment need to say about their documents: the number each goes by and what each owes now. */
export interface ReferenceFacts {
  /** The number of each document, by id. */
  readonly numbers: Readonly<Record<string, string>>;
  /** The ids of the documents that are returns (credit notes). */
  readonly returns: ReadonlySet<string>;
}

const NONE: ReferenceFacts = {
  numbers: {},
  returns: new Set(),
};

/**
 * One read for the whole payment: the approved documents of its party (one list call, whatever the number of rows), from which
 * every row takes its document's number. ERPNext shows no "owed now" figure beside the row's outstanding amount; it re-reads
 * the outstanding when the entry is validated (`payment_entry.py` `validate_allocated_amount_with_latest_data`), as the server does here.
 */
export function useReferenceFacts({
  partyType,
  party,
  ids,
}: {
  readonly partyType: string;
  readonly party: string;
  /** The ids of the documents the rows pay, in any order. */
  readonly ids: readonly string[];
}): ReferenceFacts {
  const api = useApiClient();
  const [facts, setFacts] = useState<{
    readonly key: string;
    readonly value: ReferenceFacts;
  }>();
  const wanted = [...new Set(ids.filter(Boolean))].sort().join(',');
  const key = `${partyType}|${party}|${wanted}`;
  useEffect(() => {
    if (!partyType || !party || !wanted) return;
    let live = true;
    const type = invoiceTypeOf(partyType);
    void Promise.all([
      api.request<{ data: { items: readonly Record<string, unknown>[] } }>({
        path: `documents/${type}/records`,
        query: {
          filter: JSON.stringify([
            {
              field: partyType === 'supplier' ? 'supplier' : 'customer',
              op: 'eq',
              value: party,
            },
            { field: 'status', op: 'eq', value: 'approved' },
          ]),
          sort: 'dueDate',
          limit: '200',
        },
      }),
      partyType === 'supplier' ? costDebts(api, party, true) : [],
    ])
      .then(([answer, costs]) => {
        if (!live) return;
        const numbers: Record<string, string> = {};
        const returns = new Set<string>();
        const asked = new Set(wanted.split(','));
        for (const record of answer.data.items) {
          const id = text(record.id);
          if (!asked.has(id)) continue;
          numbers[id] = text(record.number);
          if (record.isReturn === true) returns.add(id);
        }
        for (const debt of costs)
          if (asked.has(debt.id)) numbers[debt.id] = debt.number ?? '';
        setFacts({ key, value: { numbers, returns } });
      })
      .catch(() => {
        if (live) setFacts({ key, value: NONE });
      });
    return () => {
      live = false;
    };
  }, [api, partyType, party, wanted, key]);
  return facts?.key === key ? facts.value : NONE;
}
