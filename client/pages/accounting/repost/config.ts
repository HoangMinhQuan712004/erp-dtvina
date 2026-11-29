import { RefreshCw, RotateCcw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * The two repost documents (Repost Accounting Ledger, Repost Payment Ledger): the same screen with a few cells of its own.
 * `lines` is the table of vouchers, `startPath` the route that runs a saved document (`.../:id/start`).
 */
export interface RepostKind {
  readonly kind: 'accounting' | 'payment';
  readonly key: 'repostAccountingLedger' | 'repostPaymentLedger';
  readonly lines: 'vouchers' | 'repostVouchers';
  readonly path: string;
  readonly routeName: string;
  readonly icon: LucideIcon;
  readonly startPath: string;
}

export const REPOST_ACCOUNTING: RepostKind = {
  kind: 'accounting',
  key: 'repostAccountingLedger',
  lines: 'vouchers',
  path: '/repost-accounting-ledgers',
  routeName: 'accountingRepostAccountingLedgers',
  icon: RefreshCw,
  startPath: 'accounting/repostAccountingLedgers',
};

export const REPOST_PAYMENT: RepostKind = {
  kind: 'payment',
  key: 'repostPaymentLedger',
  lines: 'repostVouchers',
  path: '/repost-payment-ledgers',
  routeName: 'accountingRepostPaymentLedgers',
  icon: RotateCcw,
  startPath: 'accounting/repostPaymentLedgers',
};

/** At most this many vouchers in one repost (`validate_vouchers`; the server refuses more). */
export const MAX_VOUCHERS = 50;

/** The columns of a list: the number, the two states, what it reposts and when. */
export const REPOST_COLUMNS = {
  accounting: ['number', 'status', 'repostStatus', 'ownerId', 'createdAt', 'updatedAt'],
  payment: [
    'number',
    'status',
    'repostStatus',
    'voucherType',
    'postingDate',
    'ownerId',
    'createdAt',
    'updatedAt',
  ],
} as const;
