import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import type { PayLine } from './lines.js';
import type { CashWarning } from './model.js';

/** The limit from which cash loses the deduction, as the server's rule has it (only to choose the sentence). */
const CASH_LIMIT = 5_000_000;

/** Why paying this in cash loses money, with the way out. */
export function CashNote({
  warning,
  invoices,
  money,
  onBank,
  short = false,
}: {
  /** The short form says it in one line (mb-moi-tra-tien). */
  readonly short?: boolean;
  readonly warning: CashWarning;
  readonly invoices: readonly PayLine[];
  readonly money: (value: number) => string;
  readonly onBank?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const named = invoices.filter((row) =>
    warning.invoices.includes(row.number ?? ''),
  );
  // Several invoices of one day, none of them at the limit alone: the sentence says why they count together.
  const together =
    named.length > 1 &&
    named.every(
      (row) => row.figure < CASH_LIMIT && row.date === named[0]?.date,
    );
  const values = {
    vat: money(warning.lostVat),
    disallowed: money(warning.disallowed),
    count: named.length,
    date: named[0]?.date ? dayText(named[0].date) : '',
  };
  const way = onBank ? (
    <Button
      type='button'
      variant={short ? 'outline' : 'default'}
      className='pointer-coarse:min-h-11 @max-[30rem]/doc:w-full'
      onClick={onBank}
    >
      <Landmark aria-hidden className='size-4' />
      {t('purchasingPay.payByBank')}
    </Button>
  ) : null;
  if (short)
    return (
      <div data-short-notices='warn' role='alert' data-slot='cash-warning'>
        <div className='flex flex-wrap items-center gap-3 px-4 py-2'>
          <TriangleAlert aria-hidden className='size-4 shrink-0' />
          <p className='min-w-0 flex-1 basis-60 font-semibold'>
            {t('shortForms.pay.cash')}
          </p>
          <span data-short-notice-actions>{way}</span>
        </div>
      </div>
    );
  return (
    <div
      role='alert'
      data-slot='cash-warning'
      className='flex flex-wrap items-center gap-3 rounded-lg border border-tone-amber-border bg-tone-amber-surface p-3'
    >
      <TriangleAlert
        aria-hidden
        className='size-4 shrink-0 text-tone-amber-foreground'
      />
      <div className='min-w-0 flex-1 basis-60 text-13'>
        <p className='font-semibold'>
          {warning.lostVat > 0
            ? t('purchasingPay.cashNote.title', values)
            : t('purchasingPay.cashNote.titleExpense')}
        </p>
        <p>
          {together
            ? t('purchasingPay.cashNote.together', values)
            : t('purchasingPay.cashNote.single')}{' '}
          {warning.lostVat > 0
            ? t('purchasingPay.cashNote.then', values)
            : t('purchasingPay.cashNote.thenExpense', values)}
        </p>
      </div>
      {way}
    </div>
  );
}
