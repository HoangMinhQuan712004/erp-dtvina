import {
  CircleCheck,
  CircleX,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type { VerdictLevel } from './verdict.js';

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
 * The first line of a technical screen (docs/design/vong-2-tinh-trang-ky-thuat.md): one sentence that answers "is it all
 * right", with the buttons to put it right at its end. A single row, never a block with a second paragraph: the table
 * under it carries the detail. (`Verdict` is the older two-paragraph box the AI screens still use.)
 */
export function StatusLine({
  level,
  children,
  detail,
  actions,
}: {
  readonly level: VerdictLevel;
  readonly children: ReactNode;
  /** A second row under the sentence, for the few cases where the sentence alone leaves the reader asking "why". */
  readonly detail?: ReactNode;
  readonly actions?: ReactNode;
}): ReactElement {
  const look = LOOK[level];
  const Icon = look.icon;
  return (
    <div
      role='status'
      data-level={level}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5',
        look.box,
      )}
    >
      <Icon aria-hidden className={cn('size-5 shrink-0', look.icon_)} />
      <div className='min-w-0 flex-1 basis-60'>
        <p className='text-sm font-semibold text-pretty'>{children}</p>
        {detail ? <div className='mt-1.5'>{detail}</div> : null}
      </div>
      {actions ? (
        <div className='flex flex-wrap gap-2 sm:justify-end'>{actions}</div>
      ) : null}
    </div>
  );
}
