import type { ComponentType, ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, type Tone } from '#components/tone';

export type IconTileSize = 24 | 32 | 40 | 48;

/**
 * The corner grows with the tile so every size keeps the same squircle (about a third of its side): a 24px tile on
 * `rounded-lg` would already be a circle, and circles are people (`PersonAvatar`). The icon is half the tile.
 */
const SIZES: Record<IconTileSize, string> = {
  24: 'size-6 rounded-sm [&_svg]:size-3.5',
  32: 'size-8 rounded-md [&_svg]:size-4',
  40: 'size-10 rounded-lg [&_svg]:size-5',
  48: 'size-12 rounded-lg [&_svg]:size-6',
};

export interface IconTileProps {
  /** A Lucide icon or any component that takes `className`. */
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** The identity tone of what the tile stands for (a module, a unit, a role, a type); see `#components/tone`. */
  readonly tone: Tone;
  /** 24 in a table row or a block title, 32 in a stat tile, 40 in a page header, 48 in an empty state. */
  readonly size?: IconTileSize;
  /**
   * `strong` fills the tile with the tone's dark foreground under a card-coloured icon. Use it for at most one thing
   * on a screen, the most important one (the exact match in Ctrl+K). It takes the foreground rather than the base:
   * a white icon on most bases is under 3:1. `vivid` is the bright tile of the organisation chart, one per unit.
   */
  readonly variant?: 'soft' | 'strong' | 'vivid';
  /** A name for the tile when nothing beside it says what it is; otherwise it is decorative. */
  readonly label?: string;
  readonly className?: string;
}

/**
 * A square icon tile in an identity tone (docs/design/visual-language.md, "Ô icon"). Identity tiles are squares and
 * chips, status is a pill: never use a tile for a document's status. Colour is never the only carrier: the tile's
 * meaning is also the label or title beside it.
 */
export function IconTile({
  icon: Icon,
  tone,
  size = 32,
  variant = 'soft',
  label,
  className,
}: IconTileProps): ReactElement {
  return (
    <span
      data-slot='icon-tile'
      data-tone={tone}
      data-variant={variant}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        SIZES[size],
        TONE_CLASSES[tone][variant],
        className,
      )}
    >
      <Icon className='shrink-0' />
    </span>
  );
}
