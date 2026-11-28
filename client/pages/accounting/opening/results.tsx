import { useTranslation } from '@nocobase/i18n/client';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { formatAmount } from '../../catalogs/form-model.js';
import type { Created, Failed } from './model.js';

/** A refused row with the place it has in the table now: rows that were made have left it, so the sent number no longer fits. */
export interface PlacedFailure extends Failed {
  readonly position: number;
}

/**
 * What the tool has made and what it could not make, under the table. A made invoice opens as a drawer over the page; a refused
 * row is named by its number in the table and says why in plain words (the row itself stays in the table with the reason on its
 * cell).
 */
export function Results({
  created,
  failed,
  ownPath,
  onGo,
}: {
  readonly created: readonly Created[];
  readonly failed: readonly PlacedFailure[];
  readonly ownPath: string | undefined;
  /** Scrolls to the refused row and puts the cursor on its cell with the error. */
  readonly onGo?: (key: string) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!created.length && !failed.length) return null;
  return (
    <section
      aria-label={t('accountingOpening.results.title')}
      data-slot='opening-results'
      className='flex min-w-0 flex-col gap-4'
    >
      {failed.length ? (
        <div
          data-slot='opening-failed'
          role='alert'
          className='flex min-w-0 flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3'
        >
          <h2 className='flex items-center gap-2 text-sm font-medium text-destructive'>
            <CircleAlert aria-hidden className='size-4 shrink-0' />
            {t('accountingOpening.results.failed', { count: failed.length })}
          </h2>
          <p className='text-[13px] text-muted-foreground'>
            {t('accountingOpening.results.failedHint')}
          </p>
          <ul className='flex flex-col divide-y'>
            {failed.map((item) => (
              <li
                key={item.key}
                data-row={item.position}
                className='flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-sm'
              >
                <button
                  type='button'
                  data-action='go-to-row'
                  aria-label={t('accountingOpening.results.go', {
                    row: item.position,
                  })}
                  onClick={() => onGo?.(item.key)}
                  className='shrink-0 cursor-pointer rounded-sm font-medium text-primary tabular-nums underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:py-2'
                >
                  {t('accountingOpening.results.row', { row: item.position })}
                </button>
                <span className='min-w-0 flex-1 break-words'>
                  {t(`docs.errors.${item.reason}`, {
                    defaultValue: item.message,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {created.length ? (
        <div
          data-slot='opening-created'
          className='flex min-w-0 flex-col gap-2 rounded-lg border p-3'
        >
          <h2 className='flex items-center gap-2 text-sm font-medium'>
            <CheckCircle2
              aria-hidden
              className='size-4 shrink-0 text-(--status-success)'
            />
            {t('accountingOpening.results.created', { count: created.length })}
          </h2>
          <ul className='flex flex-col divide-y'>
            {created.map((item) => (
              <li
                key={item.id}
                className='flex min-w-0 items-center justify-between gap-3 py-1.5 text-sm'
              >
                {ownPath ? (
                  <Link
                    to={`${ownPath}/${item.kind === 'purchase' ? 'purchase-invoices' : 'sales-invoices'}/${encodeURIComponent(item.id)}`}
                    className='min-w-0 truncate rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:py-2'
                    data-slot='created-link'
                  >
                    {item.number ?? item.id}
                  </Link>
                ) : (
                  <span className='min-w-0 truncate font-medium'>
                    {item.number ?? item.id}
                  </span>
                )}
                <span className='shrink-0 tabular-nums text-muted-foreground'>
                  {item.amount === null
                    ? ''
                    : formatAmount(String(item.amount), i18n.language)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
