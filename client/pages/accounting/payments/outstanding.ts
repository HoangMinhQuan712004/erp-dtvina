import { useApiClient } from '@nocobase/app-client';
import { useCallback } from 'react';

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
      }));
    },
    [api],
  );
}
