import type { ApiClient } from '@nocobase/app-client';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { textOf } from '../doc-screen/text.js';
import { DUNNING_LINES, recalculateDunning } from './model.js';

type Row = Record<string, unknown>;

/** The cells of a payment schedule row that a dunning row repeats (dunning.py `create_dunning`: the row of `payment_schedule`). */
const FROM_SCHEDULE = [
  'paymentTerm',
  'description',
  'dueDate',
  'modeOfPayment',
  'invoicePortion',
  'paymentAmount',
  'paidAmount',
  'discountedAmount',
] as const;

/**
 * The rows `GET /accounting/dunnings/fromInvoice` answers name only the invoice, its schedule row and what is owed; the server
 * writes the rest when the notice is saved. The person sees the due date, the term and the amounts before that, so each row is
 * completed here from the invoice's own schedule row, as `create_dunning` copies it.
 */
export async function completeRows(
  api: Pick<ApiClient, 'request'>,
  rows: readonly Row[],
): Promise<Row[]> {
  const invoices = new Map<string, Promise<readonly Row[]>>();
  const scheduleOf = (invoice: string): Promise<readonly Row[]> => {
    let held = invoices.get(invoice);
    if (!held) {
      held = api
        .request<{ data: Row }>({
          path: `documents/salesInvoice/records/${encodeURIComponent(invoice)}`,
        })
        .then(({ data }) => {
          const lines = data.lines as Record<string, readonly Row[] | undefined> | undefined;
          return lines?.paymentSchedule ?? (data.paymentSchedule as readonly Row[] | undefined) ?? [];
        })
        .catch(() => []);
      invoices.set(invoice, held);
    }
    return held;
  };
  return Promise.all(
    rows.map(async (row) => {
      const schedule = (await scheduleOf(textOf(row.salesInvoice))).find(
        (item) => textOf(item.id) === textOf(row.paymentSchedule),
      );
      if (!schedule) return row;
      const filled: Row = { ...row };
      for (const name of FROM_SCHEDULE)
        if (schedule[name] !== null && schedule[name] !== undefined)
          filled[name] = schedule[name];
      return filled;
    }),
  );
}

/** The seed of the add form: the head's values and the completed rows, with the days, the interest and the totals worked out. */
export function worked(
  values: Readonly<Record<string, unknown>>,
  rows: readonly Row[],
): { values: Row; rows: Row[] } {
  const asText = (record: Row): Record<string, string> =>
    Object.fromEntries(
      Object.entries(record)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([name, value]) => [name, textOf(value)]),
    );
  const draft: CatalogDraft = {
    values: asText(values),
    lines: {
      [DUNNING_LINES]: rows.map((row, index) => ({
        key: `seed-${index}`,
        values: asText(row),
      })),
    },
  };
  const done = recalculateDunning(draft);
  return {
    values: { ...values, ...done.values },
    rows: (done.lines[DUNNING_LINES] ?? []).map((row) => ({ ...row.values })),
  };
}
