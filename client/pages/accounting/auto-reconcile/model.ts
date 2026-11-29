import type { TaskProgressStatus } from '#components/task-progress';

/** The process payment reconciliation (process_payment_reconciliation.json): the filter of one party, run in the background. */
export const AUTO_KEY = 'processPaymentReconciliation';
export const AUTO_PATH = '/auto-reconciliations';
export const AUTO_ROOT = 'accounting/processPaymentReconciliations';

/** The cells the person types (the status and the error log are the job's). */
export const AUTO_WRITTEN = [
  'partyType',
  'party',
  'receivablePayableAccount',
  'fromInvoiceDate',
  'toInvoiceDate',
  'fromPaymentDate',
  'toPaymentDate',
  'costCenter',
  'bankCashAccount',
  'defaultAdvanceAccount',
] as const;

/** The progress card's status of a process: `paused` is a wait, not a run. */
export function taskStatusOf(status: string): TaskProgressStatus {
  switch (status) {
    case 'running':
      return 'running';
    case 'completed':
      return 'completed';
    case 'failed':
    case 'partiallyReconciled':
      return 'failed';
    case 'cancelled':
      return 'canceled';
    default:
      return 'queued';
  }
}

/** "Start / Resume" shows for an approved process that is queued or paused (process_payment_reconciliation.js). */
export const canStart = (documentStatus: string, status: string): boolean =>
  documentStatus === 'approved' && (status === 'queued' || status === 'paused');

/** "Pause" shows while the process runs (the server also lets a queued one be paused). */
export const canPause = (documentStatus: string, status: string): boolean =>
  documentStatus === 'approved' && (status === 'running' || status === 'queued');

/** Whether the screen reads the progress again every few seconds. */
export const isLive = (status: string): boolean => status === 'running';

/** The reconciliation progress bar shows once the job has begun (the same statuses as the Frappe form). */
export const showsProgress = (status: string): boolean =>
  ['completed', 'running', 'paused', 'partiallyReconciled', 'failed'].includes(
    status,
  );

export const AUTO_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = {
  draft: 'neutral',
  queued: 'info',
  running: 'info',
  paused: 'warning',
  completed: 'success',
  partiallyReconciled: 'warning',
  failed: 'danger',
  cancelled: 'danger',
};

/** One pair of the log: a payment and an invoice with the amount. */
export interface Allocation {
  readonly id: string;
  readonly referenceType: string;
  readonly referenceName: string;
  readonly invoiceType: string;
  readonly invoiceNumber: string;
  readonly allocatedAmount: string;
  readonly reconciled: boolean;
  readonly lastError: string;
}

export interface Progress {
  readonly status: string;
  readonly logStatus: string | null;
  readonly processed: number;
  readonly total: number;
  readonly errorLog: string | null;
}
