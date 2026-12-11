import {
  CircleCheck,
  CircleX,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

/** The three levels of Tình trạng hệ thống, plus `idle` for "nothing to judge yet" (no key made, nothing scheduled). */
export type VerdictLevel = 'ok' | 'warn' | 'down' | 'idle';

const LOOK: Readonly<
  Record<
    VerdictLevel,
    { readonly icon: LucideIcon; readonly box: string; readonly icon_: string }
  >
> = {
  ok: {
    icon: CircleCheck,
    box: 'border-(--status-success)/25 bg-(--status-success-background)',
    icon_: 'text-(--status-success)',
  },
  warn: {
    icon: TriangleAlert,
    box: 'border-(--status-warning)/25 bg-(--status-warning-background)',
    icon_: 'text-(--status-warning)',
  },
  down: {
    icon: CircleX,
    box: 'border-destructive/25 bg-destructive/10',
    icon_: 'text-destructive',
  },
  idle: {
    icon: CircleCheck,
    box: 'border-border bg-muted/50',
    icon_: 'text-muted-foreground',
  },
};

/**
 * The first thing on each technical screen (docs/design/lam-lai-ky-thuat.md, mục 3): one sentence that answers "is it all
 * right", the next line says what to do, and the buttons to do it. Worked out in the browser from what the screen has
 * already read, so it adds no request and no new check.
 */
export function Verdict({
  level,
  title,
  children,
  actions,
}: {
  readonly level: VerdictLevel;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}): ReactElement {
  const look = LOOK[level];
  const Icon = look.icon;
  return (
    <div
      role='status'
      data-level={level}
      className={cn(
        'flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-start',
        look.box,
      )}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', look.icon_)} />
      <div className='min-w-0 flex-1'>
        <h2 className='text-base font-semibold text-balance'>{title}</h2>
        {children ? (
          <div className='mt-1 text-sm text-pretty text-foreground/80'>
            {children}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className='flex flex-wrap gap-2 sm:justify-end'>{actions}</div>
      ) : null}
    </div>
  );
}
