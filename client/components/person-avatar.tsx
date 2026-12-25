import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { RefreshCwIcon, UserRoundIcon } from 'lucide-react';
import { cn } from 'cn';

import { OverflowPopover } from '#components/overflow-popover';
import { initialsOf, type PersonAvatarSize } from '#components/person-initials';
import { SOFTWARE } from '#components/shown-name';
import { TONE_CLASSES, toneOf } from '#components/tone';
import { Avatar, AvatarFallback, AvatarImage } from '#components/ui/avatar';

const SIZES: Record<PersonAvatarSize, { root: string; text: string }> = {
  24: { root: 'size-6', text: 'text-xs [&_svg]:size-3.5' },
  32: { root: 'size-8', text: 'text-xs [&_svg]:size-4' },
  40: { root: 'size-10', text: 'text-sm [&_svg]:size-5' },
  48: { root: 'size-12', text: 'text-base [&_svg]:size-6' },
};

export interface PersonAvatarProps {
  /** The user's stable id; the avatar's tone is hashed from it, so a person keeps one colour everywhere. */
  readonly id: string | number;
  /** The person's display name, for the initials and the accessible name. */
  readonly name?: string | null;
  /** A photo URL; while it loads, or if it fails, the initials show. */
  readonly src?: string | null;
  /** 24 in a stack or dense cell, 32 in a table row, 40 or 48 in a header. */
  readonly size?: PersonAvatarSize;
  /**
   * The name is already written beside the avatar (a table row): hide the avatar from assistive technology so the
   * name is not read twice.
   */
  readonly decorative?: boolean;
  readonly className?: string;
}

/**
 * A person's round avatar (visual-language.md, "Avatar"): the photo, or the initials on the surface of the person's
 * tone. The tone is hashed from the user id and is not stored or chosen.
 */
export function PersonAvatar({
  id,
  name,
  src,
  size = 32,
  decorative = false,
  className,
}: PersonAvatarProps): ReactElement {
  const { t } = useTranslation();
  const software = id === SOFTWARE;
  const label = software
    ? t('identity.automatic')
    : name?.trim() || t('identity.unnamedPerson');
  const initials = name && !software ? initialsOf(name) : '';
  const tone = toneOf(id);
  return (
    <Avatar
      data-tone={tone}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      className={cn(SIZES[size].root, className)}
    >
      {src ? <AvatarImage src={src} alt='' /> : null}
      <AvatarFallback
        className={cn(
          'font-semibold tracking-tight',
          SIZES[size].text,
          TONE_CLASSES[tone].soft,
        )}
      >
        {initials ||
          (software ? (
            <RefreshCwIcon aria-hidden />
          ) : (
            <UserRoundIcon aria-hidden />
          ))}
      </AvatarFallback>
    </Avatar>
  );
}

export interface AvatarStackPerson {
  readonly id: string | number;
  readonly name?: string | null;
  readonly src?: string | null;
}

export interface AvatarStackProps {
  readonly people: readonly AvatarStackPerson[];
  /** What the people are, for assistive technology and the heading of the "+N" list ("Members of Sales"). */
  readonly label: string;
  readonly size?: 24 | 32;
  /** How many avatars show before "+N"; the doc's rule is four. */
  readonly max?: number;
  /** A trailing count or text, such as the number of members, written after the stack. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * Several people as overlapping avatars (visual-language.md, "AvatarStack"): the first four, then "+N", which opens
 * the rest on hover, tap or Enter.
 */
export function AvatarStack({
  people,
  label,
  size = 24,
  max = 4,
  children,
  className,
}: AvatarStackProps): ReactElement {
  const shown = people.length > max ? people.slice(0, max) : people;
  const hidden = people.slice(shown.length);
  return (
    <div
      role='group'
      aria-label={label}
      className={cn('inline-flex items-center gap-2', className)}
    >
      <div className='flex items-center -space-x-1.5 *:ring-2 *:ring-card'>
        {shown.map((person) => (
          <PersonAvatar
            key={person.id}
            id={person.id}
            name={person.name}
            src={person.src}
            size={size}
          />
        ))}
        {hidden.length > 0 ? (
          <OverflowPopover
            count={hidden.length}
            title={label}
            className={cn('rounded-full', SIZES[size].root)}
          >
            <ul className='flex flex-col gap-2'>
              {hidden.map((person) => (
                <li key={person.id} className='flex items-center gap-2'>
                  <PersonAvatar
                    id={person.id}
                    name={person.name}
                    src={person.src}
                    size={24}
                    decorative
                  />
                  <PersonName name={person.name} />
                </li>
              ))}
            </ul>
          </OverflowPopover>
        ) : null}
      </div>
      {children ? (
        <span className='text-sm text-muted-foreground tabular-nums'>
          {children}
        </span>
      ) : null}
    </div>
  );
}

function PersonName({ name }: { readonly name?: string | null }) {
  const { t } = useTranslation();
  return (
    <span className='truncate'>
      {name?.trim() || t('identity.unnamedPerson')}
    </span>
  );
}
