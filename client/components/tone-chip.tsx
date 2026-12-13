import type { ComponentType, ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { OverflowPopover } from '#components/overflow-popover';
import { TONE_CLASSES, type Tone } from '#components/tone';

/** About 6px in every preset: a 24px chip stays a rounded rectangle, clearly apart from a status pill. */
const CHIP_CORNER = 'rounded-[calc(var(--radius)*0.45)]';

export interface ToneChipProps {
  readonly tone: Tone;
  readonly children: ReactNode;
  /** A small leading icon, such as the unit or role icon. */
  readonly icon?: ComponentType<{ readonly className?: string }>;
  /** A frame in the tone's border colour, for a chip that sits on a tinted ground. */
  readonly bordered?: boolean;
  /** A 6px dot of the tone before the text, for a chip that is a state; an identity chip has none. */
  readonly dot?: boolean;
  /** A long text wraps inside the chip instead of being cut (a name in a table's name column is never cut, rule 22). */
  readonly wrap?: boolean;
  readonly className?: string;
}

/**
 * An identity chip for a unit, a role or a scope (visual-language.md, "Chip nhận diện"): the tone's surface and text,
 * a small corner and never a pill, because pills are statuses (`StatusBadge`). The corner is `CHIP_CORNER`, under
 * half the theme's `rounded-md`: with this theme's 0.8rem radius a 24px chip on `rounded-md` already reads as a pill.
 * The text always names the thing, so colour is never the only carrier.
 */
export function ToneChip({
  tone,
  children,
  icon: Icon,
  bordered = false,
  dot = false,
  wrap = false,
  className,
}: ToneChipProps): ReactElement {
  return (
    <span
      data-slot='tone-chip'
      data-tone={tone}
      className={cn(
        'inline-flex max-w-full min-w-0 shrink-0 items-center gap-1 border border-transparent px-2 text-xs font-medium',
        wrap ? 'min-h-6 py-0.5 whitespace-normal' : 'h-6 whitespace-nowrap',
        CHIP_CORNER,
        TONE_CLASSES[tone].soft,
        bordered && TONE_CLASSES[tone].border,
        className,
      )}
    >
      {dot ? (
        <span
          aria-hidden='true'
          className='size-1.5 shrink-0 rounded-full'
          style={{ background: `var(--tone-${tone})` }}
        />
      ) : null}
      {Icon ? <Icon className='size-3.5 shrink-0' /> : null}
      <span className={wrap ? 'min-w-0 break-words' : 'truncate'}>
        {children}
      </span>
    </span>
  );
}

export interface ToneChipItem {
  readonly key: string;
  readonly label: ReactNode;
  readonly tone: Tone;
  readonly icon?: ComponentType<{ readonly className?: string }>;
}

export interface ToneChipListProps {
  /** The chips in their order of importance: the main unit, the first role. */
  readonly items: readonly ToneChipItem[];
  /** What the chips are ("Units", "Roles"), for assistive technology and the heading of the open list. */
  readonly label: string;
  /** How many chips show before "+N"; a table cell shows one. */
  readonly max?: number;
  /** A long name wraps inside its chip instead of being cut (a chip in a table cell, where "…" is not allowed, rule 22). */
  readonly wrap?: boolean;
  readonly className?: string;
}

/**
 * Several chips in one table cell: the first `max` (one by default) and "+N", which opens every chip on hover, tap or
 * Enter (visual-language.md, "Chip nhận diện").
 */
export function ToneChipList({
  items,
  label,
  max = 1,
  wrap = false,
  className,
}: ToneChipListProps): ReactElement | null {
  if (items.length === 0) return null;
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <div
      role='group'
      aria-label={label}
      className={cn('flex min-w-0 flex-wrap items-center gap-1', className)}
    >
      {shown.map((item) => (
        <ToneChip key={item.key} tone={item.tone} icon={item.icon} wrap={wrap}>
          {item.label}
        </ToneChip>
      ))}
      {rest > 0 ? (
        <OverflowPopover
          count={rest}
          title={label}
          className={cn('h-6 px-1.5', CHIP_CORNER)}
        >
          <ul className='flex flex-wrap gap-1'>
            {items.map((item) => (
              <li key={item.key} className='max-w-full'>
                <ToneChip tone={item.tone} icon={item.icon}>
                  {item.label}
                </ToneChip>
              </li>
            ))}
          </ul>
        </OverflowPopover>
      ) : null}
    </div>
  );
}
