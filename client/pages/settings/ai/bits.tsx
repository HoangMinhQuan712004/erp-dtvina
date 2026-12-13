import { useTranslation } from '@nocobase/i18n/client';
import type { ComponentType, ReactElement, ReactNode } from 'react';

import { CellStack } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { Skeleton } from '#components/ui/skeleton';
import { cn } from 'cn';

import { SettingsError } from '../shared.js';
import type { Look } from './looks.js';
import { ENABLED_COLOUR, RUNNER_STATUS_COLOUR } from './model.js';
import type { RunnerStatus } from '@nocobase/app-plugin-agents/shared/runners';

/** A section of an AI tab: its name, one line of help, and its buttons on the right. Never folds. */
export function Section({
  title,
  hint,
  actions,
  children,
  testId,
  icon,
  tone = 'slate',
}: {
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly tone?: Tone;
  readonly title?: ReactNode;
  readonly hint?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly testId?: string;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3' data-testid={testId}>
      {title || actions ? (
        <div className='flex flex-wrap items-center justify-end gap-x-4 gap-y-2'>
          {title ? (
            <div className='flex min-w-0 flex-1 items-center gap-2.5'>
              {icon ? <IconTile icon={icon} tone={tone} size={32} /> : null}
              <div className='min-w-0'>
                <h2 className='text-[16px] font-semibold'>{title}</h2>
                {hint ? (
                  <p className='text-sm text-muted-foreground'>{hint}</p>
                ) : null}
              </div>
            </div>
          ) : null}
          {actions ? (
            <div className='flex flex-wrap items-center gap-2'>{actions}</div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A runner's state in its own bright colour, rectangular, no dot (owner rules 2026-12-12). */
export function RunnerState({
  status,
  size,
}: {
  readonly status: RunnerStatus;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge
      status={RUNNER_STATUS_COLOUR[status]}
      dot={false}
      size={size}
      className='rounded-md'
    >
      {t(`aiDesk.runnerState.${status}`)}
    </StatusBadge>
  );
}

export function OnOffState({
  on,
  labels,
}: {
  readonly on: boolean;
  readonly labels: readonly [string, string];
}): ReactElement {
  return (
    <StatusBadge
      status={ENABLED_COLOUR[on ? 'on' : 'off']}
      dot={false}
      className='rounded-md'
    >
      {on ? labels[0] : labels[1]}
    </StatusBadge>
  );
}

/** A table's placeholder while it loads, the shape of the table so nothing jumps. */
export function TableSkeleton({
  rows = 3,
}: {
  readonly rows?: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      aria-label={t('settings.loading')}
      className='flex flex-col gap-px overflow-hidden rounded-lg border'
    >
      <Skeleton className='h-9 w-full rounded-none' />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className='h-12 w-full rounded-none' />
      ))}
    </div>
  );
}

/** What stands where a table would be, when there is nothing to list yet: an icon tile, one line, the action. */
export function PlainEmpty({
  title,
  children,
  className,
  icon,
  tone = 'slate',
  action,
}: {
  readonly title: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly tone?: Tone;
  readonly action?: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='ai-empty'
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-lg border px-4 py-4 text-sm',
        className,
      )}
    >
      {icon ? <IconTile icon={icon} tone={tone} size={40} /> : null}
      <div className='min-w-0 flex-1'>
        <p className='font-medium'>{title}</p>
        {children ? (
          <div className='mt-1 text-muted-foreground'>{children}</div>
        ) : null}
      </div>
      {action ? <div className='shrink-0'>{action}</div> : null}
    </div>
  );
}

/** A read that failed: one red line with the retry, the other sections of the page keep working. */
export function LoadError({
  error,
  retry,
}: {
  readonly error: unknown;
  readonly retry: () => void;
}): ReactElement | null {
  return error ? <SettingsError error={error} retry={retry} /> : null;
}

/** A table's first cell: a small icon tile in the kind's own tone, then the name and one line under it. */
export function LookCell({
  look,
  primary,
  secondary,
  size = 24,
}: {
  readonly size?: 24 | 32;
  readonly look: Look;
  readonly primary: ReactNode;
  readonly secondary?: ReactNode;
}): ReactElement {
  return (
    <span className='flex items-center gap-2.5'>
      <IconTile icon={look.icon} tone={look.tone} size={size} />
      <CellStack wrap primary={primary} secondary={secondary} />
    </span>
  );
}
