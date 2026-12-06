import { useTranslation } from '@nocobase/i18n/client';
import { Building2, ShieldCheck } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { PersonCell } from '#components/data-table';
import { StatusBadge } from '#components/status-badge';
import { ToneChip, ToneChipList } from '#components/tone-chip';
import { toneOf, type IdentityTone } from '#components/tone';

import {
  accountState,
  relativeTime,
  formatDate,
  STATE_TONE,
  type Position,
} from './model.js';

/**
 * A user in a row: the shared `PersonCell` (avatar, name, muted second line) with the username and the email on the
 * second line. The username never shrinks; the email truncates first (UX review F4).
 */
export function UserCell({
  id,
  name,
  username,
  email,
  children,
  nameSlot,
}: {
  readonly id: string;
  readonly name: string;
  readonly username?: string | null;
  readonly email?: string | null;
  /** Something beside the name, such as a "You" label. */
  readonly children?: ReactNode;
  /** The name as a link; plain text when omitted. */
  readonly nameSlot?: ReactNode;
}): ReactElement {
  return (
    <span
      className='block min-w-52 max-w-80'
      title={[name, username, email].filter(Boolean).join('\n')}
    >
      <PersonCell
        id={id}
        name={name}
        primary={
          <span className='font-semibold'>
            {nameSlot ?? name}
            {children ? <> {children}</> : null}
          </span>
        }
        secondary={
          username || email ? (
            <span className='flex min-w-0 gap-2'>
              {username ? <span className='shrink-0'>{username}</span> : null}
              {email ? (
                <span className='min-w-0 wrap-anywhere whitespace-normal'>
                  {email}
                </span>
              ) : null}
            </span>
          ) : undefined
        }
      />
    </span>
  );
}

/** The account's state as a pill (status layer): active or disabled. */
export function UserStateBadge({
  user,
  size,
}: {
  readonly user: { readonly disabledAt: string | null };
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  const state = accountState(user);
  return (
    <StatusBadge tone={STATE_TONE[state]} size={size}>
      {t(`userAdmin.state.${state}`)}
    </StatusBadge>
  );
}

/** "2 hours ago" with the full time on hover; "Never signed in" as an info pill when the person never did. */
export function LastActive({
  iso,
}: {
  readonly iso: string | null | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const text = relativeTime(iso, i18n.language);
  if (!text)
    return iso === null ? (
      <StatusBadge tone='info' size='sm'>
        {t('userAdmin.never')}
      </StatusBadge>
    ) : (
      <span className='text-muted-foreground'>{t('userAdmin.unknown')}</span>
    );
  return (
    <time
      dateTime={iso ?? undefined}
      title={formatDate(iso, i18n.language, true)}
      className='whitespace-nowrap'
    >
      {text}
    </time>
  );
}

/**
 * Role chips, each in the role's own tone, the first `max` then "+N". `tone` is the tone picked for each role
 * (`useRoleTone` from the permissions data, read once by the page); without it the key is hashed.
 */
export function RoleChips({
  keys,
  title,
  tone: toneOfRole = toneOf,
  max = 2,
  className,
}: {
  readonly keys: readonly string[];
  readonly title: (key: string) => string;
  readonly tone?: (key: string) => IdentityTone;
  readonly max?: number;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  if (!keys.length)
    return (
      <span className='text-muted-foreground'>{t('userAdmin.noRoles')}</span>
    );
  return (
    <ToneChipList
      label={t('userAdmin.columns.roles')}
      max={max}
      className={className}
      items={keys.map((key) => ({
        key,
        label: title(key),
        tone: toneOfRole(key),
        icon: ShieldCheck,
      }))}
    />
  );
}

export function UnitChip({
  id,
  title,
  tone,
}: {
  readonly id: string;
  readonly title: string;
  readonly tone: (unitId: string) => IdentityTone;
}): ReactElement {
  return (
    <ToneChip tone={tone(id)} icon={Building2}>
      {title}
    </ToneChip>
  );
}

/** "Head" or "Deputy" beside a job title; staff shows nothing. */
export function PositionChip({
  position,
}: {
  readonly position: Position | null | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (position !== 'head' && position !== 'deputy') return null;
  return (
    <span className='inline-flex h-5 shrink-0 items-center rounded-[calc(var(--radius)*0.45)] border px-1.5 text-xs text-muted-foreground'>
      {t(`userAdmin.position.${position}`)}
    </span>
  );
}
