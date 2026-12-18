import { today } from '../../accounting/invoices/draft.js';
import { daysPast, numberOf } from '../model.js';

/** How many days an invoice still owed is late; 0 or less when it is not. */
export function overdueBy(record: Readonly<Record<string, unknown>>): number {
  const due = typeof record.dueDate === 'string' ? record.dueDate : '';
  return due &&
    record.status === 'approved' &&
    numberOf(record.outstandingAmount) > 0
    ? daysPast(due, today())
    : 0;
}
