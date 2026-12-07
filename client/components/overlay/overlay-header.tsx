import { TriangleAlert } from 'lucide-react';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import {
  PersonAvatar,
  type AvatarStackPerson,
} from '#components/person-avatar';
import type { Tone } from '#components/tone';
import { DialogDescription, DialogTitle } from '#components/ui/dialog';

/** A 44px avatar: whose record the dialog is about. */
export function PersonLead({
  id,
  name,
}: {
  readonly id: string | number;
  readonly name?: string | null;
}): ReactElement {
  return <PersonAvatar id={id} name={name} size={40} className='size-11' />;
}

/** A 44px icon tile in the identity tone of a module, a unit or a role. */
export function TileLead({
  icon,
  tone,
  label,
}: {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  readonly label?: string;
}): ReactElement {
  return (
    <IconTile
      icon={icon}
      tone={tone}
      size={48}
      label={label}
      className='size-11 [&_svg]:size-5'
    />
  );
}

/** The light red tile of a dialog that warns before something is lost. */
export function DangerLead(): ReactElement {
  return (
    <span
      aria-hidden
      className='inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive'
    >
      <TriangleAlert className='size-5' />
    </span>
  );
}

/**
 * Several people at once: avatars of 32px overlapping 6px, each with a 2px ring in the dialog's own colour so no
 * initials are hidden (docs/design/dialogs.md, "Thẳng hàng"). Shows the first four and a "+N" tile.
 */
export function StackLead({
  people,
  max = 4,
}: {
  readonly people: readonly AvatarStackPerson[];
  readonly max?: number;
}): ReactElement {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span aria-hidden className='flex shrink-0 items-center -space-x-1.5'>
      {shown.map((person) => (
        <PersonAvatar
          key={person.id}
          id={person.id}
          name={person.name}
          size={32}
          decorative
          className='ring-2 ring-popover'
        />
      ))}
      {rest > 0 ? (
        <span className='inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground ring-2 ring-popover'>
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

export interface OverlayHeaderProps {
  /** Who or what the dialog is about: `PersonLead`, `TileLead`, `StackLead` or `DangerLead`. */
  readonly lead?: ReactNode;
  /** The task in a small line: "Sửa người dùng". */
  readonly eyebrow?: ReactNode;
  /** The record's name, or the question a danger dialog asks; it is the dialog's accessible name. */
  readonly title: ReactNode;
  /** Read out only, for a sentence the screen does not need to show. */
  readonly description?: ReactNode;
  /** Chips and badges on a row of their own: the state, the unit, the role, a relevant fact. One element each, no "·". */
  readonly meta?: ReactNode;
}

/**
 * The head of an identity dialog (docs/design/dialogs.md, "Đầu hộp"): the lead and the name share one row, vertically
 * centred; the chips sit on their own row under it, starting at the same left edge as the body and the footer. The
 * name wraps rather than being cut. The close button is the panel's, in the top right corner, which the right padding
 * leaves free.
 */
export function OverlayHeader({
  lead,
  eyebrow,
  title,
  description,
  meta,
}: OverlayHeaderProps): ReactElement {
  return (
    <header
      data-slot='overlay-header'
      className='shrink-0 border-b py-4 pr-14 pl-4 sm:pl-(--overlay-pad) max-sm:pt-6'
    >
      <div className='flex items-center gap-3'>
        {lead}
        {/* One heading holds the task and the name, so the dialog is named "Sửa người dùng Tạ Thị Hoa". */}
        <DialogTitle className='flex min-w-0 flex-col gap-0.5 text-16! leading-snug font-semibold break-words'>
          {eyebrow ? (
            <span className='text-[12.5px] leading-4 font-normal text-muted-foreground'>
              {eyebrow}
            </span>
          ) : null}
          <span>{title}</span>
        </DialogTitle>
      </div>
      {description ? (
        <DialogDescription className='sr-only'>{description}</DialogDescription>
      ) : null}
      {meta ? (
        <div
          data-slot='overlay-meta'
          className={cn('mt-3 flex flex-wrap items-center gap-1.5')}
        >
          {meta}
        </div>
      ) : null}
    </header>
  );
}
