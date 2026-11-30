import { describe, expect, it } from 'vitest';

import {
  DUNNING_LINES,
  interestOf,
  letterTextOf,
  overdueDays,
  recalculateDunning,
} from '../../client/pages/accounting/dunning/model';
import { completeRows, worked } from '../../client/pages/accounting/dunning/rows';
import {
  AUTO_TONES,
  canPause,
  canStart,
  isLive,
  showsProgress,
  taskStatusOf,
} from '../../client/pages/accounting/auto-reconcile/model';
import {
  canMailRequest,
  canMakePayment,
} from '../../client/pages/accounting/payment-request/model';
import { parseInvoice } from '../../client/pages/accounting/payment-request/screens';
import { serverPrefillPath } from '../../client/pages/accounting/payments/prefill';

const row = (key: string, values: Record<string, string>) => ({ key, values });

describe('the dunning model (U11-B13)', () => {
  it('counts the days from the due date to the posting date', () => {
    expect(overdueDays('2026-11-29', '2026-10-15')).toBe(45);
    expect(overdueDays('2026-10-15', '2026-10-15')).toBe(0);
    expect(overdueDays('2026-10-01', '2026-10-15')).toBe(-14);
    expect(overdueDays('', '2026-10-15')).toBe(0);
  });

  it('works the interest as dunning.calculate_interest does: debt × rate ÷ 365 × days, rounded', () => {
    expect(interestOf(2_000_000, 45, 10)).toBe(24_658);
    expect(interestOf(0, 45, 10)).toBe(0);
    expect(interestOf(2_000_000, 45, 0)).toBe(0);
    expect(interestOf(Number.NaN, 45, 10)).toBe(0);
  });

  it('works the days, the interest and the four totals of a draft', () => {
    const draft = recalculateDunning({
      values: { postingDate: '2026-11-29', rateOfInterest: '10', dunningFee: '10000' },
      lines: {
        [DUNNING_LINES]: [
          row('a', { dueDate: '2026-10-15', outstanding: '2000000' }),
          row('b', { dueDate: '2026-11-14', outstanding: '500000' }),
        ],
      },
    });
    const [first, second] = draft.lines[DUNNING_LINES]!;
    expect(first!.values.overdueDays).toBe('45');
    expect(first!.values.interest).toBe('24658');
    expect(second!.values.overdueDays).toBe('15');
    expect(second!.values.interest).toBe('2055');
    expect(draft.values.totalOutstanding).toBe('2500000');
    expect(draft.values.totalInterest).toBe('26713');
    expect(draft.values.dunningAmount).toBe('36713');
    expect(draft.values.grandTotal).toBe('2536713');
  });

  it('takes the letter text of the language, else the default one', () => {
    const rows = [
      row('1', { language: 'vi', bodyText: 'Xin chào', closingText: 'Trân trọng' }),
      row('2', { language: 'en', bodyText: 'Hello', closingText: 'Regards', isDefaultLanguage: 'true' }),
    ];
    expect(letterTextOf(rows, 'vi')?.bodyText).toBe('Xin chào');
    expect(letterTextOf(rows, 'fr')?.bodyText).toBe('Hello');
    expect(letterTextOf([], 'vi')).toBeUndefined();
  });

  it('completes the rows of the seed from the invoice schedule, as create_dunning copies them', async () => {
    const calls: string[] = [];
    const api = {
      request: async ({ path }: { path: string }) => {
        calls.push(path);
        return {
          data: {
            lines: {
              paymentSchedule: [
                {
                  id: 's1',
                  paymentTerm: 'term-1',
                  dueDate: '2026-10-15',
                  invoicePortion: '100',
                  paymentAmount: '2000000',
                  paidAmount: '0',
                },
              ],
            },
          },
        };
      },
    };
    const filled = await completeRows(api as never, [
      { salesInvoice: 'inv', paymentSchedule: 's1', outstanding: 2_000_000 },
      { salesInvoice: 'inv', paymentSchedule: 'unknown', outstanding: 1 },
    ]);
    // One read for the invoice, however many rows it has.
    expect(calls).toHaveLength(1);
    expect(filled[0]).toMatchObject({ dueDate: '2026-10-15', paymentTerm: 'term-1', paymentAmount: '2000000' });
    expect(filled[1]).toEqual({ salesInvoice: 'inv', paymentSchedule: 'unknown', outstanding: 1 });
    const made = worked({ postingDate: '2026-11-29', rateOfInterest: '10' }, [filled[0]!]);
    expect(made.rows[0]!.overdueDays).toBe('45');
    expect(made.values.grandTotal).toBe('2024658');
  });
});

describe('the payment request model (U11-B13)', () => {
  it('offers "Tạo phiếu chi" only for an outward request that is initiated or partially paid (payment_request.js:74-77)', () => {
    expect(canMakePayment('approved', 'outward', 'initiated')).toBe(true);
    expect(canMakePayment('approved', 'outward', 'partiallyPaid')).toBe(true);
    expect(canMakePayment('approved', 'outward', 'paid')).toBe(false);
    expect(canMakePayment('approved', 'inward', 'requested')).toBe(false);
    expect(canMakePayment('approved', 'inward', 'partiallyPaid')).toBe(false);
    expect(canMakePayment('draft', 'outward', 'draft')).toBe(false);
    expect(canMakePayment('approved', 'outward', 'cancelled')).toBe(false);
  });

  it('offers the mail only for an inward request that is not paid, initiated or cancelled', () => {
    expect(canMailRequest('approved', 'inward', 'requested')).toBe(true);
    expect(canMailRequest('approved', 'outward', 'requested')).toBe(false);
    expect(canMailRequest('approved', 'inward', 'paid')).toBe(false);
    expect(canMailRequest('approved', 'inward', 'initiated')).toBe(false);
    expect(canMailRequest('draft', 'inward', 'draft')).toBe(false);
  });

  it('reads the invoice the add link carries', () => {
    expect(parseInvoice('salesInvoice:abc')).toEqual({ type: 'salesInvoice', id: 'abc' });
    expect(parseInvoice('purchaseInvoice:x')).toEqual({ type: 'purchaseInvoice', id: 'x' });
    expect(parseInvoice('item:abc')).toBeUndefined();
    expect(parseInvoice('salesInvoice')).toBeUndefined();
  });
});

describe('the automatic reconciliation model (U11-B13)', () => {
  it('shows Start for a queued or paused approved process and Pause while it runs or waits', () => {
    expect(canStart('approved', 'queued')).toBe(true);
    expect(canStart('approved', 'paused')).toBe(true);
    expect(canStart('approved', 'running')).toBe(false);
    expect(canStart('approved', 'completed')).toBe(false);
    expect(canStart('draft', 'queued')).toBe(false);
    expect(canPause('approved', 'running')).toBe(true);
    expect(canPause('approved', 'queued')).toBe(true);
    expect(canPause('approved', 'paused')).toBe(false);
  });

  it('reads the progress again only while the job runs, and shows the bar once it has begun', () => {
    expect(isLive('running')).toBe(true);
    expect(isLive('paused')).toBe(false);
    for (const status of ['running', 'paused', 'completed', 'failed', 'partiallyReconciled'])
      expect(showsProgress(status)).toBe(true);
    for (const status of ['draft', 'queued', 'cancelled']) expect(showsProgress(status)).toBe(false);
  });

  it('maps every state to the progress bar and a tone', () => {
    expect(taskStatusOf('running')).toBe('running');
    expect(taskStatusOf('completed')).toBe('completed');
    expect(taskStatusOf('partiallyReconciled')).toBe('failed');
    expect(taskStatusOf('cancelled')).toBe('canceled');
    expect(taskStatusOf('paused')).toBe('queued');
    for (const status of ['draft', 'queued', 'running', 'paused', 'completed', 'partiallyReconciled', 'failed', 'cancelled'])
      expect(AUTO_TONES[status]).toBeTruthy();
  });
});

describe('the payment entry that starts from a dunning or a payment request (U11-B13)', () => {
  it('asks the server for the values and rows, by the link the button carries', () => {
    expect(serverPrefillPath(new URLSearchParams('fromDunning=d1'))).toBe(
      'accounting/dunnings/d1/paymentEntry',
    );
    expect(serverPrefillPath(new URLSearchParams('fromRequest=r1'))).toBe(
      'accounting/paymentRequests/r1/paymentEntry',
    );
    expect(serverPrefillPath(new URLSearchParams('fromInvoice=salesInvoice:x'))).toBeUndefined();
    expect(serverPrefillPath(new URLSearchParams(''))).toBeUndefined();
  });
});
