import { useTranslation } from '@nocobase/i18n/client';
import { Check, Plus } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';

import { DocTotals } from './doc-totals.js';

/** The pane width from which the balance is a card in the right column (the frame's own rule, `DocumentFrame`). */
const CARD_FROM_PX = 1024;

/**
 * Whether the pane the element sits in is wide enough for the right column. Measured like `DocLines` does (the frame's
 * `@container/doc`, else the parent); not measured (a test, the first paint) it is wide, so the card is the default.
 */
function useCardLayout(ref: { readonly current: HTMLElement | null }): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const pane =
      node.closest<HTMLElement>('[data-slot="document-frame"]') ??
      node.parentElement ??
      node;
    const measure = (): void =>
      setWide(pane.clientWidth >= CARD_FROM_PX || pane.clientWidth === 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ref]);
  return wide;
}

export interface DocBalanceProps {
  readonly debit: number;
  readonly credit: number;
  /** How a figure is written (the application's number format). */
  readonly format: (value: number) => string;
  /**
   * "Thêm dòng cân": adds a line that carries the difference on the side that is short. Left out, the document only reads
   * (an entry in view) and there is no button.
   */
  readonly onBalance?: () => void;
  /** The total in words, once the two sides agree. */
  readonly words?: ReactNode;
  /** The server's refusal of the balance, shown with the figures it is about. */
  readonly error?: string;
  readonly className?: string;
}

/**
 * The balance of a double-entry document (docs/design/accounting-ui.md, "Khối cân Nợ Có"): the one place Debit, Credit and
 * their difference stand. One element in the frame's `totals` slot, drawn as a card of the right column from 64rem of pane
 * and as a one-row strip under the lines below it, so the figures are on the screen once either way.
 *
 * Unbalanced it changes its whole tone to red and says by how much and on which side; with an `onBalance` it offers the
 * line that closes the gap. Balanced it is green and says "Cân" with the one figure both sides hold (the sub-lines of a
 * card appear only when they differ from the total, rule "a sub-total only when it differs"). With no line at all it is quiet.
 * It carries the id `doc-totals`, so the save bar leaves its own figure out while this one is in the viewport.
 */
export function DocBalance({
  debit,
  credit,
  format,
  onBalance,
  words,
  error,
  className,
}: DocBalanceProps): ReactElement | null {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const card = useCardLayout(ref);
  const difference = Math.round((debit - credit) * 1e6) / 1e6;
  const empty = debit === 0 && credit === 0;
  const level = difference === 0;
  const tone = empty ? undefined : level ? 'ok' : 'danger';
  const side = t(
    difference > 0 ? 'doc.balance.debitOver' : 'doc.balance.creditOver',
  );
  const gap = format(Math.abs(difference));
  const add = onBalance ? (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      data-action='add-balancing-line'
      className='bg-card text-foreground pointer-coarse:h-11'
      onClick={onBalance}
    >
      <Plus data-icon='inline-start' />
      {t('doc.balance.add', { amount: gap })}
    </Button>
  ) : null;
  const refusal = error ? (
    <p
      role='alert'
      data-field='difference'
      aria-invalid='true'
      className='text-[13px] leading-5 text-destructive'
    >
      {error}
    </p>
  ) : null;

  if (card)
    return (
      <div
        ref={ref}
        data-slot='doc-balance'
        data-layout='card'
        data-level={String(level)}
        className={className}
      >
        <DocTotals
          label={t(
            empty
              ? 'doc.balance.both'
              : level
                ? 'doc.balance.balanced'
                : 'doc.balance.difference',
          )}
          total={format(level ? debit : Math.abs(difference))}
          tone={tone}
          lines={
            level
              ? []
              : [
                  {
                    key: 'debit',
                    label: t('doc.balance.debit'),
                    value: format(debit),
                  },
                  {
                    key: 'credit',
                    label: t('doc.balance.credit'),
                    value: format(credit),
                  },
                ]
          }
          extra={
            level ? undefined : (
              <div className='grid gap-2.5'>
                <p className='text-[13px] leading-5 text-muted-foreground'>
                  {side} {t('doc.balance.mustBalance')}
                </p>
                {refusal}
                {add}
              </div>
            )
          }
          words={level && !empty ? words : undefined}
        />
      </div>
    );

  if (empty)
    return <div ref={ref} data-slot='doc-balance' data-layout='strip' hidden />;
  return (
    <div
      ref={ref}
      id='doc-totals'
      data-slot='doc-balance'
      data-layout='strip'
      data-tone={tone}
      data-level={String(level)}
      role={level ? 'status' : 'alert'}
      className={cn(
        'flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border px-4 py-3 text-sm',
        level
          ? 'border-tone-green-border bg-tone-green-surface text-tone-green-foreground'
          : 'border-destructive/50 bg-destructive/10 text-destructive',
        className,
      )}
    >
      {level ? (
        <>
          <span className='inline-flex items-center gap-1.5 font-semibold'>
            <Check aria-hidden className='size-4' />
            {t('doc.balance.balanced')}
          </span>
          <span>
            {t('doc.balance.both')}{' '}
            <b data-total='debit' className='font-semibold tabular-nums'>
              {format(debit)}
            </b>
          </span>
        </>
      ) : (
        <>
          <span>
            {t('doc.balance.debit')}{' '}
            <b data-total='debit' className='font-semibold tabular-nums'>
              {format(debit)}
            </b>
          </span>
          <span>
            {t('doc.balance.credit')}{' '}
            <b data-total='credit' className='font-semibold tabular-nums'>
              {format(credit)}
            </b>
          </span>
          <span className='min-w-0 flex-1 basis-60'>
            {t('doc.balance.difference')}{' '}
            <b data-total='difference' className='font-bold tabular-nums'>
              {gap}
            </b>
            , {side} {t('doc.balance.mustBalance')}
          </span>
          {add}
          {refusal ? <div className='basis-full'>{refusal}</div> : null}
        </>
      )}
    </div>
  );
}
