import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

export interface DocTotalLine {
  readonly key: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** `danger` for a difference that is not zero, `warning` for an amount still to allocate, `ok` for balanced. */
  readonly tone?: 'danger' | 'warning' | 'ok';
}

/**
 * The totals card of a document (docs/design/accounting-ui.md, "Khối tổng"): the one place a document's total appears.
 * Two tiers: above, on `--accent`, the label and the figure at 24px; below, a line per amount that differs (goods,
 * each tax, the rounding difference when there is one), then, read-only, a progress bar and "Còn nợ". There is no
 * "Tổng" row that repeats the figure above, and nothing here is a field: the extra discount boxes of a form come in
 * through `extra`.
 *
 * `tone` colours the top tier by the state of the document: `danger` when it does not balance, `ok` when it does.
 */
export function DocTotals({
  label,
  total,
  tone,
  lines = [],
  extra,
  progress,
  progressLabel,
  outstanding,
  words,
  footer,
  className,
}: {
  readonly label: ReactNode;
  readonly total: ReactNode;
  readonly tone?: 'danger' | 'ok';
  readonly lines?: readonly DocTotalLine[];
  /** A block between the lines and the words: the extra discount's two boxes. */
  readonly extra?: ReactNode;
  /** The paid share (0 to 1) of a posted document. */
  readonly progress?: number;
  /** What the bar says beside it ("Đã trả 40%"); the bar alone is a figure without words. */
  readonly progressLabel?: ReactNode;
  readonly outstanding?: {
    readonly label: ReactNode;
    readonly value: ReactNode;
  };
  readonly words?: ReactNode;
  /** After the words, inside the card ("Các lần thanh toán"). */
  readonly footer?: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const share =
    progress === undefined ? undefined : Math.min(1, Math.max(0, progress));
  return (
    <div
      data-slot='doc-totals'
      data-tone={tone}
      id='doc-totals'
      className={cn(
        '@container/totals overflow-hidden rounded-xl border bg-card',
        className,
      )}
    >
      <div
        data-slot='doc-totals-head'
        className={cn(
          'flex items-baseline justify-between gap-3 bg-accent px-4 py-3.5 text-accent-foreground',
          tone === 'danger' && 'bg-destructive/10 text-destructive',
          tone === 'ok' && 'bg-tone-green-surface text-tone-green-foreground',
        )}
      >
        <span className='text-sm font-semibold'>{label}</span>
        <span className='text-2xl leading-none font-bold whitespace-nowrap tabular-nums'>
          {total}
        </span>
      </div>
      {lines.length || outstanding || share !== undefined ? (
        // Across a wide card (the whole row of a narrow pane) the lines make two columns, so a label is never a hand's width away
        // from its figure.
        <dl className='grid gap-2 px-4 py-3 text-sm @min-[36rem]/totals:grid-cols-2 @min-[36rem]/totals:gap-x-10'>
          {lines.map((line) => (
            <div
              key={line.key}
              className='flex items-baseline justify-between gap-3'
            >
              <dt className='min-w-0'>{line.label}</dt>
              <dd
                data-total={line.key}
                className={cn(
                  'text-right whitespace-nowrap tabular-nums',
                  line.tone === 'danger' && 'font-semibold text-destructive',
                  line.tone === 'warning' &&
                    'font-semibold text-tone-amber-foreground',
                  line.tone === 'ok' &&
                    'font-semibold text-tone-green-foreground',
                )}
              >
                {line.value}
              </dd>
            </div>
          ))}
          {share !== undefined && progressLabel ? (
            <div className='text-xs text-muted-foreground @min-[36rem]/totals:col-span-2'>
              {progressLabel}
            </div>
          ) : null}
          {share !== undefined ? (
            <div
              role='progressbar'
              aria-label={
                typeof outstanding?.label === 'string'
                  ? outstanding.label
                  : undefined
              }
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
              className='h-1.5 overflow-hidden rounded-full bg-muted @min-[36rem]/totals:col-span-2'
            >
              <div
                className='h-full rounded-full bg-primary'
                style={{ width: `${share * 100}%` }}
              />
            </div>
          ) : null}
          {outstanding ? (
            <div className='flex items-baseline justify-between gap-3 border-t pt-2 @min-[36rem]/totals:col-span-2'>
              <dt className='text-[15px] font-semibold'>{outstanding.label}</dt>
              <dd className='text-[15px] font-semibold whitespace-nowrap tabular-nums'>
                {outstanding.value}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {extra ? <div className='border-t px-4 py-3'>{extra}</div> : null}
      {words ? (
        <p
          data-slot='doc-totals-words'
          className='border-t px-4 py-3 text-[12.5px] leading-5 text-muted-foreground'
        >
          {t('doc.totals.words', { words })}
        </p>
      ) : null}
      {footer ? <div className='border-t px-4 py-3'>{footer}</div> : null}
    </div>
  );
}
