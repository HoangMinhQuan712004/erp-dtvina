import { useTranslation } from '@nocobase/i18n/client';
import { Ban } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

export interface DocMetaItem {
  readonly key: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** Parts of the four-part row: the customer takes two. */
  readonly span?: 1 | 2 | 4;
  /** The party: bold, one line while it fits. */
  readonly strong?: boolean;
  /** The small line under the value: the tax number and address, not a second field. */
  readonly sub?: ReactNode;
  /** A date past due: only the day is coloured, never a second "Quá hạn". */
  readonly tone?: 'danger';
}

const blank = (value: ReactNode): boolean =>
  value === null || value === undefined || value === '' || value === false;

const SPAN = {
  1: 'col-span-1',
  2: 'col-span-2',
  4: 'col-span-2 @min-[40rem]/doc:col-span-4',
} as const;

/**
 * The meta of a document in view: a four-column `dl` (two below 40rem of pane), the label small above, the value
 * below. A field without a value is not drawn: no "Chưa đặt", no "–", and a switch that is off says nothing.
 */
export function DocMeta({
  items,
  className,
}: {
  readonly items: readonly DocMetaItem[];
  readonly className?: string;
}): ReactElement | null {
  const shown = items.filter((item) => !blank(item.value));
  if (!shown.length) return null;
  return (
    <dl
      data-slot='doc-meta'
      className={cn(
        'grid grid-cols-2 gap-x-4 gap-y-3.5 @min-[40rem]/doc:grid-cols-4',
        className,
      )}
    >
      {shown.map((item) => (
        <div key={item.key} className={cn('min-w-0', SPAN[item.span ?? 1])}>
          <dt className='text-xs text-muted-foreground'>{item.label}</dt>
          <dd
            className={cn(
              'text-sm [overflow-wrap:anywhere]',
              item.strong && 'font-semibold',
              item.tone === 'danger' && 'font-semibold text-destructive',
            )}
          >
            {item.value}
          </dd>
          {item.sub ? (
            <dd className='text-[12.5px] leading-4 text-muted-foreground'>
              {item.sub}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/**
 * The facts line of a record read on the shared frame (record-layout.md rules 3, 28, 36): muted label, dark value, one wrapping
 * line. Text only, never inputs. A pair wraps whole (`record-fact`), so a label is never left at the end of a line without its
 * value; the party's sub text (the tax number) follows its value on the same pair.
 */
export function RecordFacts({
  items,
  className,
}: {
  readonly items: readonly DocMetaItem[];
  readonly className?: string;
}): ReactElement | null {
  const shown = items.filter((item) => !blank(item.value));
  if (!shown.length) return null;
  return (
    <dl
      data-slot='record-facts'
      className={cn(
        'flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[15px]',
        className,
      )}
    >
      {shown.map((item) => (
        <div
          key={item.key}
          data-slot='record-fact'
          className='flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1.5'
        >
          <dt className='text-[14px] leading-[17px] text-muted-foreground'>
            {item.label}
          </dt>
          <dd
            className={cn(
              'min-w-0 text-[15px] leading-[18px] font-medium [overflow-wrap:anywhere]',
              item.strong && 'font-semibold',
              item.tone === 'danger' && 'text-destructive',
            )}
          >
            {item.value}
          </dd>
          {item.sub ? (
            <dd className='text-[12px] leading-[15px] text-muted-foreground [overflow-wrap:anywhere]'>
              {item.sub}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/**
 * The strip at the head of a cancelled document: grey-red over the whole card, the amounts kept below, the way back
 * said in words ("… Nhân bản để lập lại").
 */
export function DocCancelledNote({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='doc-cancelled'
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm',
        className,
      )}
    >
      <Ban aria-hidden className='mt-0.5 size-4 shrink-0 text-destructive' />
      <div className='min-w-0'>
        <p className='font-semibold text-destructive'>
          {t('doc.view.cancelledTitle')}
        </p>
        <p className='text-muted-foreground'>{children}</p>
      </div>
    </div>
  );
}

/**
 * The top of a document in view, in the order of a paper invoice: the cancelled note, the meta, a slot under the meta for what
 * the type adds (an approved payment's exchange gain or loss), then what the type draws. The lines and the totals come from
 * `DocumentFrame`, whose slots hold them.
 */
export function DocView({
  cancelled,
  meta,
  afterApproval,
  children,
  className,
  facts = false,
}: {
  readonly cancelled?: ReactNode;
  readonly meta?: readonly DocMetaItem[];
  /** Draw the meta as the facts line of the shared frame (`RecordFacts`) instead of the four-column grid. */
  readonly facts?: boolean;
  readonly afterApproval?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div data-slot='doc-view' className={cn('grid min-w-0 gap-5', className)}>
      {cancelled ? <DocCancelledNote>{cancelled}</DocCancelledNote> : null}
      {meta ? (
        facts ? (
          <RecordFacts items={meta} />
        ) : (
          <DocMeta items={meta} />
        )
      ) : null}
      {afterApproval ? (
        <div data-slot='doc-after-approval'>{afterApproval}</div>
      ) : null}
      {children}
    </div>
  );
}
