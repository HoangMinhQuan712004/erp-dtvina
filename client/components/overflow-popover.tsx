import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

export interface OverflowPopoverProps {
  /** How many items the "+N" stands for. */
  readonly count: number;
  /** The full list, shown when the "+N" is hovered, tapped or opened with the keyboard. */
  readonly children: ReactNode;
  /** The shape of the "+N": a chip's corner or an avatar's circle. */
  readonly className?: string;
  /** The heading of the open list, naming what it lists ("Units", "Members"). */
  readonly title?: ReactNode;
}

/**
 * The "+N" after the first items of a short list (`ToneChipList`, `AvatarStack`): a real button, so a pointer opens
 * it on hover, a finger on tap and the keyboard on Enter, never hover only. Under a finger its invisible hit area is
 * 44px; the visible chip stays small.
 */
export function OverflowPopover({
  count,
  children,
  className,
  title,
}: OverflowPopoverProps): ReactElement {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger
        data-slot='overflow-more'
        openOnHover
        delay={150}
        aria-label={t('identity.showMore', { count })}
        className={cn(
          'relative inline-flex shrink-0 cursor-pointer items-center justify-center bg-muted text-xs font-medium text-muted-foreground tabular-nums outline-none hover:bg-hover hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-hover aria-expanded:text-foreground',
          // At least 44px under a finger through an invisible ::after, so the visible chip keeps its size beside the
          // chips it follows (responsive review 2026-11-21: a 44px grey box looked broken); a mouse needs neither.
          'pointer-coarse:after:absolute pointer-coarse:after:-inset-[10px]',
          className,
        )}
      >
        {t('identity.moreCount', { count })}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-auto max-w-72'>
        {title ? (
          <p className='text-xs font-medium text-muted-foreground'>{title}</p>
        ) : null}
        {children}
      </PopoverContent>
    </Popover>
  );
}
