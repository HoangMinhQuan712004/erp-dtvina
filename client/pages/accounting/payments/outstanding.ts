import { useApiClient } from '@nocobase/app-client';
import { useCallback, useEffect, useState } from 'react';

import type { Outstanding } from './calc.js';

/**
 * The invoices a party still owes or is owed, for the payment's box "Lấy chứng từ còn nợ" (docs/design/accounting-ui.md 6):
 * the approved invoices of the party whose outstanding amount is not 0, oldest due first. A return (a credit note) has a
 * negative amount owed and is a document to settle too. Read from the invoice type's own list, so it is the viewer's view of
 * them: the server still reads the amounts again when the payment is saved and approved.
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
      return answer.data.items.map((record): Outstanding => ({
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
        isReturn: record.isReturn === true,
      }));
    },
    [api],
  );
}

// ---- The documents a payment already allocates to ------------------------------------------------------------------------

/** What the allocation rows of a payment need to say about their documents: the number each goes by and what each owes now. */
export interface ReferenceFacts {
  /** The number of each document, by id. */
  readonly numbers: Readonly<Record<string, string>>;
  /** What each document owes now, by id; a document the read did not return is left out (not known to differ). */
  readonly current: ReadonlyMap<string, number>;
  /** The ids of the documents that are returns (credit notes). */
  readonly returns: ReadonlySet<string>;
}

const NONE: ReferenceFacts = {
  numbers: {},
  current: new Map(),
  returns: new Set(),
};

/**
 * One read for the whole payment: the approved documents of its party (one list call, whatever the number of rows), from which
 * every row takes its document's number and its outstanding amount *now*. A row's own `outstandingAmount` is what the document
 * owed when the entry was made; the two differ when the payment itself was approved since (its allocation took the debt down) or
 * when another entry paid the document in between, and the table shows the current figure beside the old one only then. A
 * document the read does not return (more than 200 open ones, or a cancelled one) is not shown as differing.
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
    void api
      .request<{ data: { items: readonly Record<string, unknown>[] } }>({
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
      })
      .then((answer) => {
        if (!live) return;
        const numbers: Record<string, string> = {};
        const current = new Map<string, number>();
        const returns = new Set<string>();
        const asked = new Set(wanted.split(','));
        for (const record of answer.data.items) {
          const id = text(record.id);
          if (!asked.has(id)) continue;
          numbers[id] = text(record.number);
          current.set(id, Number(text(record.outstandingAmount) || '0'));
          if (record.isReturn === true) returns.add(id);
        }
        setFacts({ key, value: { numbers, current, returns } });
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
