import { useTranslation } from '@nocobase/i18n/client';
import { CloudOffIcon, RotateCwIcon, type LucideIcon } from 'lucide-react';
import {
  useId,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';

/** One framed block of the home page: its title, a note beside it, and rows or figures under a rule. */
export function HomeBlock({
  title,
  note,
  children,
  busy = false,
  slot,
  className,
}: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly children: ReactNode;
  readonly busy?: boolean;
  readonly slot: string;
  readonly className?: string;
}): ReactElement {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      aria-busy={busy || undefined}
      data-slot={slot}
      className={cn('min-w-0 rounded-xl border bg-card', className)}
    >
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-3'>
        <h2 id={id} className='font-heading text-16 font-semibold'>
          {title}
        </h2>
        {note ? <p className='text-sm text-muted-foreground'>{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * One line of the text a placeholder stands for: a bar inside a box exactly as high as the line (`1lh`), so a block that
 * loads as placeholders and then fills with text changes no height.
 */
export function Line({
  className,
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <span aria-hidden className='block h-[1lh] py-[0.2lh]'>
      {/* A span with Skeleton's look: Skeleton is a div, and a div inside the <p> that holds a Line is invalid HTML (React's
          hydration warning "<div> cannot be a descendant of <p>"). */}
      <span
        data-slot='skeleton'
        className={cn(
          'block h-full animate-pulse rounded-md bg-muted',
          className,
        )}
      />
    </span>
  );
}

/** A row of a block that opens something: a whole-width link, at least 44px under a finger. */
export const ROW_LINK =
  'flex min-h-14 min-w-0 items-center gap-3 px-4 py-2 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset';

/**
 * The icon square of the home page: neutral (`--muted`) so no row wears a colour of its own; `accent` is the one place the
 * page uses the brand colour on an icon (the card "làm trước" and "Tạo nhanh").
 */
export function Tile({
  icon: Icon,
  accent = false,
  size = 'md',
  className,
}: {
  readonly icon: LucideIcon | ComponentType<{ readonly className?: string }>;
  readonly accent?: boolean;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly className?: string;
}): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md',
        size === 'sm' && 'size-6 [&_svg]:size-3.5',
        size === 'md' && 'size-8 [&_svg]:size-4',
        size === 'lg' && 'size-11 rounded-lg [&_svg]:size-5',
        accent
          ? 'bg-[color-mix(in_srgb,var(--primary)_12%,var(--card))] text-primary'
          : 'bg-muted text-foreground',
        className,
      )}
    >
      <Icon />
    </span>
  );
}

/** A block that could not be read: what failed, when the server stopped answering, and one button to ask again. */
export function BlockError({
  title,
  at,
  onRetry,
  className,
}: {
  readonly title: string;
  readonly at: Date | undefined;
  readonly onRetry: () => void;
  readonly className?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const time = at
    ? new Intl.DateTimeFormat(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(at)
    : '';
  return (
    <div
      role='alert'
      data-slot='home-error'
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-4',
        className,
      )}
    >
      <span
        aria-hidden
        className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--status-cancelled)_12%,var(--card))] text-(--status-cancelled-foreground) [&_svg]:size-4.5'
      >
        <CloudOffIcon />
      </span>
      <div className='min-w-0 flex-1 basis-60'>
        <p className='text-[0.9375rem] font-semibold'>{title}</p>
        <p className='text-sm text-muted-foreground'>
          {time
            ? t('homeDashboard.error.at', { time })
            : t('homeDashboard.error.noAnswer')}{' '}
          {t('homeDashboard.error.others')}
        </p>
      </div>
      <Button
        variant='outline'
        className='border-border text-foreground pointer-coarse:min-h-11 max-sm:w-full'
        onClick={onRetry}
      >
        <RotateCwIcon aria-hidden />
        {t('homeDashboard.retry')}
      </Button>
    </div>
  );
}
