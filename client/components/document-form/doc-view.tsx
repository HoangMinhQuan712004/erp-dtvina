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
 * The top of a document in view, in the order of a paper invoice: the cancelled note, the meta, the slot for "Sửa sau khi
 * duyệt" (closed until asked: `AfterApprovalEditor` goes here, in place under the meta), then what the type draws. The
 * lines and the totals come from `DocumentFrame`, whose slots hold them.
 */
export function DocView({
  cancelled,
  meta,
  afterApproval,
  children,
  className,
}: {
  readonly cancelled?: ReactNode;
  readonly meta?: readonly DocMetaItem[];
  readonly afterApproval?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div data-slot='doc-view' className={cn('grid min-w-0 gap-5', className)}>
      {cancelled ? <DocCancelledNote>{cancelled}</DocCancelledNote> : null}
      {meta ? <DocMeta items={meta} /> : null}
      {afterApproval ? (
        <div data-slot='doc-after-approval'>{afterApproval}</div>
      ) : null}
      {children}
    </div>
  );
}
