import type { LucideIcon } from 'lucide-react';
import {
  useId,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

/**
 * Classes that show a per-item "⋯", "⋮" or pen only on demand: under the mouse, in keyboard focus, while its menu is
 * open, and always under touch (components.md, "the record side column", rule 7). The row holding it is `group/item`.
 */
export const hoverReveal =
  'opacity-0 group-hover/item:opacity-100 group-focus-within/item:opacity-100 has-[[aria-expanded=true]]:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100';

/**
 * One block of the record's side column, and (with `placement='main'`) of the narrow page's main column: one heading
 * style, one rhythm, a full line above every block but the first. Without `title` no heading is drawn and `aria-label`
 * names the block.
 */
export function SideSection({
  title,
  count,
  action,
  placement = 'side',
  className,
  children,
  'aria-label': ariaLabel,
  dataSlot = 'record-block',
  sectionProps,
}: {
  readonly title?: string;
  readonly count?: number;
  /** At the end of the heading row: a `SideSectionAction`. */
  readonly action?: ReactNode;
  readonly placement?: 'side' | 'main' | 'tab';
  readonly className?: string;
  readonly children: ReactNode;
  /** Required without `title`. */
  readonly 'aria-label'?: string;
  readonly dataSlot?: string;
  /** Extra attributes of the `<section>`: drop handlers. */
  readonly sectionProps?: HTMLAttributes<HTMLElement>;
}): ReactElement {
  const headingId = useId();
  const main = placement === 'main';
  // `tab`: the section is the whole content of a tab that already says its name and count (rule 25): no visible heading,
  // no line above, the action alone on a thin row at the right.
  const tab = placement === 'tab';
  return (
    <section
      {...sectionProps}
      data-slot={dataSlot}
      data-placement={placement}
      aria-labelledby={title ? headingId : undefined}
      aria-label={title ? undefined : ariaLabel}
      className={cn(
        'min-w-0 border-t py-3 first:border-t-0',
        !main && !tab && 'px-4',
        tab && 'border-t-0 py-0',
        className,
      )}
    >
      {title ? (
        <div
          className={cn(
            'mb-1 flex min-h-7 items-center justify-between gap-2',
            tab && 'justify-end',
          )}
        >
          <h2
            id={headingId}
            className={cn(
              'flex min-w-0 items-baseline gap-2 font-semibold',
              tab && 'sr-only',
              main
                ? 'text-sm text-foreground'
                : 'text-xs text-muted-foreground',
            )}
          >
            {title}
            {count ? (
              <span className='text-xs font-normal text-muted-foreground tabular-nums'>
                {count}
              </span>
            ) : null}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** The icon button at the end of a block's heading: ghost, with a tooltip and an accessible name. */
export function SideSectionAction({
  icon: Icon,
  label,
  title,
  onClick,
  disabled,
  busy,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  /** Tooltip text when it says more than the name (a size limit). */
  readonly title?: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly busy?: boolean;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            aria-busy={busy || undefined}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        <Icon aria-hidden className={cn(busy && 'animate-spin')} />
      </TooltipTrigger>
      <TooltipContent>{title ?? label}</TooltipContent>
    </Tooltip>
  );
}

/** Label and value rows without a heading: "Hạn mức công nợ  50.000.000". */
export function PropertyList({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <dl className='grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5'>
      {children}
    </dl>
  );
}

export function PropertyRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <>
      <dt className='flex min-h-8 items-center text-sm text-muted-foreground'>
        {label}
      </dt>
      <dd className='flex min-h-8 min-w-0 items-center text-sm break-words text-foreground tabular-nums'>
        {children}
      </dd>
    </>
  );
}
