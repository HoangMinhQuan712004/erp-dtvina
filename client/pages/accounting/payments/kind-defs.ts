import { Banknote } from 'lucide-react';

// What the payment entry's route needs from its kind and nothing heavier (perf-load, 2026-12-14; see `kinds.ts`, which re-exports it).
export const PAYMENT_TYPE = 'paymentEntry';
export const PAYMENT_ROUTE_NAME = 'accountingPaymentEntries';
export const PAYMENT_PATH = '/payment-entries';
export const PAYMENT_ICON = Banknote;
