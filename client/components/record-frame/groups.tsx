import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Children, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { CutText } from '#components/cut-text';

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';

/**
 * A titled group of the property column (record-layout.md rules 10-16, 18, 24, 27): a small muted title, no card. Inside it a
 * `DocField` is laid out label left, control right (rule 11: every value on one edge), and a long text takes the whole row
 * under its label (rule 16, `stacked`). Only a group that is rarely used (`rare`: In ấn) may be closed, and only by its
 * title and a lucide arrow (rule 24); a required field is never inside one. An error in a closed group opens it
 * (`forceOpen`), so the cursor can reach the field.
 *
 * In a read view a group with nothing to show is not drawn (`empty`, rule 18).
 */
export function PropertyGroup({
  title,
  rare = false,
  defaultOpen = false,
  forceOpen = false,
  empty = false,
  stacked = false,
  children,
  className,
}: {
  readonly title: ReactNode;
  readonly rare?: boolean;
  readonly defaultOpen?: boolean;
  readonly forceOpen?: boolean;
  readonly empty?: boolean;
  /** The fields keep the label above the control: a paragraph, an address. */
  readonly stacked?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<boolean | null>(null);
  if (empty) return null;
  const body = (
    <div
      data-slot='property-group-body'
      data-stacked={stacked || undefined}
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] gap-1.5',
        !stacked &&
          // Label left, control right; a hint, a sub line or an error takes the row under both (rule 11).
          '[&_[data-slot=doc-field]]:grid [&_[data-slot=doc-field]]:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] [&_[data-slot=doc-field]]:items-center [&_[data-slot=doc-field]]:gap-x-2 [&_[data-slot=doc-field]]:gap-y-1 [&_[data-slot=doc-field]>*:nth-child(n+3)]:col-span-2 [&_[data-slot=doc-field]>div:first-child_label]:font-normal [&_[data-slot=doc-field]>div:first-child]:truncate [&_[data-slot=doc-field]>div:first-child]:font-normal [&_[data-slot=doc-field]>div:first-child]:text-muted-foreground [&_[data-slot=catalog-picker]_span.wrap-anywhere]:truncate [&_[data-slot=doc-field]>div:first-child_label]:block [&_[data-slot=doc-field]>div:first-child_label]:truncate [&_[data-slot=select-trigger]]:whitespace-nowrap [&_[data-slot=doc-field]_input]:truncate [&_[data-slot=doc-field]:has([data-slot=catalog-picker],[data-slot=select-trigger])]:grid-cols-[minmax(0,1fr)] [&_[data-slot=doc-field]:has([data-slot=catalog-picker],[data-slot=select-trigger])>div:first-child]:overflow-visible [&_[data-slot=doc-field]:has([data-slot=catalog-picker],[data-slot=select-trigger])>div:first-child_label]:whitespace-normal [&_[data-slot=doc-field][data-long-label]]:grid-cols-[minmax(0,1fr)] [&_[data-slot=doc-field][data-allow-stacked]]:grid-cols-[minmax(0,1fr)] [&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:truncate',
      )}
    >
      {children}
    </div>
  );
  if (!rare)
    return (
      <section
        data-slot='property-group'
        className={cn('grid gap-1.5 py-3', className)}
      >
        <h3 className='text-xs font-semibold text-muted-foreground'>{title}</h3>
        {body}
      </section>
    );
  const open = forceOpen || (chosen ?? defaultOpen);
  const name = typeof title === 'string' ? title : '';
  return (
    <Collapsible
      open={open}
      onOpenChange={setChosen}
      data-slot='property-group'
      data-rare
      className={cn('py-3', className)}
    >
      <CollapsibleTrigger
        aria-label={
          name
            ? t(open ? 'doc.fold.close' : 'doc.fold.open', { title: name })
            : undefined
        }
        className='flex min-h-8 w-full items-center justify-between gap-2 rounded text-left text-xs font-semibold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
      >
        {title}
        {open ? (
          <ChevronDown aria-hidden className='size-4 shrink-0' />
        ) : (
          <ChevronRight aria-hidden className='size-4 shrink-0' />
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className='pt-1.5'>{body}</CollapsibleContent>
    </Collapsible>
  );
}

/**
 * One read-only row of a group: label left, value right (rule 11); `long` puts a paragraph or an address under its label (rule 16).
 * It carries `data-slot='doc-field'`, so the group's grid lays it out like an input row.
 */
export function ReadRow({
  label,
  children,
  long = false,
  wrapLabel = false,
  name,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
  readonly long?: boolean;
  /** A label that stays beside its value and takes a second line when the column is short ("Mã của cơ quan thuế"). */
  readonly wrapLabel?: boolean;
  readonly name?: string;
}): ReactElement {
  // A value too long for the right half (an account name) goes under its label, left-aligned, like the mockup (rule 16).
  const parts = Children.toArray(children);
  const plain =
    parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : undefined;
  // A label longer than the 7rem column stands above its value, whole (rule 22), like a long value.
  const stacked =
    long ||
    (!wrapLabel && plain !== undefined && plain.length > 22) ||
    (!wrapLabel && typeof label === 'string' && label.length > 18);
  return (
    <div
      data-slot='doc-field'
      data-doc-field={name}
      className={cn('min-w-0', stacked && 'grid-cols-1!')}
    >
      {wrapLabel ? (
        <div className='text-[13px] break-words whitespace-normal! text-clip! overflow-visible!'>
          {label}
        </div>
      ) : typeof label === 'string' ? (
        <CutText text={label} lines={1} as='div' className='text-[13px]' />
      ) : (
        <div className='truncate text-[13px]'>{label}</div>
      )}
      <div
        data-slot='read-value'
        className={cn(
          'min-w-0 text-[13px] font-medium text-foreground',
          stacked
            ? 'break-words whitespace-pre-line'
            : wrapLabel
              ? 'text-right break-all'
              : 'truncate text-right',
        )}
        title={!stacked ? plain : undefined}
      >
        {children}
      </div>
    </div>
  );
}

/** One figure of a group: label left, figure right; `big` is the total or what is owed, one step larger (rule 11). */
export function FigureRow({
  label,
  value,
  name,
  big = false,
  tone,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly name?: string;
  readonly big?: boolean;
  readonly tone?: 'danger' | 'warning' | 'ok';
}): ReactElement {
  return (
    <div
      data-slot='money-row'
      className={cn(
        'flex items-baseline justify-between gap-3 text-[13px]',
        big && 'pt-1 text-[16px] font-bold',
      )}
    >
      <span
        className={cn(
          'min-w-0',
          big ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        {label}
      </span>
      <span
        data-total={name}
        className={cn(
          'text-right font-medium whitespace-nowrap tabular-nums',
          big && 'font-bold',
          tone === 'danger' && 'font-semibold text-destructive',
          tone === 'warning' && 'font-semibold text-tone-amber-foreground',
          tone === 'ok' && 'font-semibold text-tone-green-foreground',
        )}
      >
        {value}
      </span>
    </div>
  );
}
