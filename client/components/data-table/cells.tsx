import type { ComponentType, ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { CutText } from '#components/cut-text';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import type { Tone } from '#components/tone';

/**
 * Two pieces of one cell on two lines: the main value, then a muted line under it (an account, a unit, a type). Never
 * joined by a separator character on one line (owner rule 2026-11-20). Both lines truncate with the cell; pass the full
 * text as `title` on the cell's container when it can be cut.
 */
export function CellStack({
  primary,
  secondary,
  className,
  wrap,
}: {
  readonly primary: ReactNode;
  readonly secondary?: ReactNode;
  readonly className?: string;
  /**
   * `true`: the first line may take two lines before it is cut. `'full'`: both lines wrap as far as they need and are
   * never cut (a name an accountant chose and must read whole, such as a print template's).
   */
  readonly wrap?: boolean | 'full';
}): ReactElement {
  return (
    <span className={cn('flex min-w-0 flex-col', className)}>
      {wrap === true && (typeof primary === 'string' || typeof primary === 'number') ? (
        // Two lines, then "…" with the whole name in a tooltip (record-layout.md rule 22: a cut without its tooltip is a defect).
        <CutText text={String(primary)} lines={2} className='break-words' />
      ) : (
        <span
          className={
            wrap === 'full'
              ? 'break-words whitespace-normal'
              : wrap
                ? 'line-clamp-2 break-words whitespace-normal'
                : 'truncate'
          }
        >
          {primary}
        </span>
      )}
      {secondary ? (
        <span
          className={cn(
            'text-xs text-muted-foreground',
            wrap === 'full' ? 'break-words whitespace-normal' : 'truncate',
          )}
        >
          {secondary}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A person in a table row (visual-language.md, "Mẫu dòng trong bảng"): the 32px avatar in the person's tone, the name,
 * and a muted second line such as the account. The name is written beside the avatar, so the avatar is decorative.
 * `name` is what the avatar's initials come from; `primary` may wrap it in a link.
 */
export function PersonCell({
  id,
  name,
  src,
  primary,
  secondary,
  size = 24,
  className,
}: {
  readonly id: string | number;
  readonly name: string;
  readonly src?: string | null;
  /** The name as shown, such as a `RecordLink`; defaults to `name`. */
  readonly primary?: ReactNode;
  readonly secondary?: ReactNode;
  readonly size?: 24 | 32;
  readonly className?: string;
}): ReactElement {
  return (
    <span className={cn('flex min-w-0 items-start gap-2', className)}>
      <PersonAvatar id={id} name={name} src={src} size={size} decorative />
      <CellStack primary={primary ?? name} secondary={secondary} />
    </span>
  );
}

/**
 * A thing that is not a person in a table row: a square icon tile in its identity tone (an action type, a table, a
 * system actor, a module), then its name and a muted second line. Squares are things, circles are people.
 */
export function TileCell({
  icon,
  tone,
  primary,
  secondary,
  size = 24,
  className,
}: {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  readonly primary: ReactNode;
  readonly secondary?: ReactNode;
  /** 24 beside one line, 32 beside two lines that should line up with a person's avatar. */
  readonly size?: 24 | 32;
  readonly className?: string;
}): ReactElement {
  return (
    <span className={cn('flex min-w-0 items-start gap-2', className)}>
      <IconTile icon={icon} tone={tone} size={size} />
      <CellStack primary={primary} secondary={secondary} />
    </span>
  );
}
