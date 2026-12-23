import { useTranslation } from '@nocobase/i18n/client';
import { Building2, ShieldCheck } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { ToneChip, ToneChipList } from '#components/tone-chip';
import { toneOf, type IdentityTone } from '#components/tone';

import {
  accountState,
  relativeTime,
  formatDate,
  STATE_TONE,
  withoutDefaultRole,
  type Position,
} from './model.js';

/** An email or a username with a place to break after each "@" and "." (a long address wraps there, never inside a word). */
function breakable(text: string): ReactNode {
  return text
    .split(/(?<=[@.])/u)
    .flatMap((part, index) =>
      index === 0 ? [part] : [<wbr key={index} />, part],
    );
}

/**
 * A user in a row, on ONE line (owner 2026-12-06, a 32px row): avatar, the name, then the email in muted text. When room
 * runs short the email goes under the name and breaks after "@" or "." (rule 22: nothing is cut). The
 * username, which the row no longer shows, stays in the tooltip and in the search.
 */
export function UserCell({
  id,
  name,
  username,
  email,
  children,
  nameSlot,
  stacked = false,
  face,
}: {
  readonly id: string;
  readonly name: string;
  readonly username?: string | null;
  readonly email?: string | null;
  /** Something beside the name, such as a "You" label. */
  readonly children?: ReactNode;
  /** The name as a link; plain text when omitted. */
  readonly nameSlot?: ReactNode;
  /**
   * The email always sits under the name (soat-phien-truoc-lam.md, Người dùng): every row of a list has the same shape,
   * so the rows do not alternate between one and two lines depending on how long an address is.
   */
  readonly stacked?: boolean;
  /** A 32px avatar with the letters of the last two words, as mock `mo-nguoi-dung` draws it ("VK"). */
  readonly face?: boolean;
}): ReactElement {
  const second = email ?? username;
  if (stacked)
    return (
      <span
        className='flex min-w-0 items-center gap-2'
        title={[name, username, email].filter(Boolean).join('\n')}
      >
        <PersonAvatar
          id={id}
          name={face ? name.trim().split(/\s+/u).slice(-2).join(' ') : name}
          size={face ? 32 : 24}
          decorative
        />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5'>
            <span className='min-w-0 font-semibold break-words'>
              {nameSlot ?? name}
            </span>
            {children}
          </span>
          {second ? (
            <span className='min-w-0 text-12 text-muted-foreground'>
              {breakable(second)}
            </span>
          ) : null}
        </span>
      </span>
    );
  return (
    <span
      // The avatar and the name share one row, centred on it (a card on a phone, 2026-12-13).
      className='flex min-w-0 items-center gap-2'
      title={[name, username, email].filter(Boolean).join('\n')}
    >
      <PersonAvatar id={id} name={name} size={24} decorative />
      <span className='flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2'>
        <span className='max-w-full min-w-0 font-semibold break-words'>
          {nameSlot ?? name}
          {children ? <> {children}</> : null}
        </span>
        {second ? (
          // An email is never cut (rule 22): when the line is short it goes under the name and breaks after "@" or ".".
          <span className='max-w-full min-w-0 text-muted-foreground'>
            {breakable(second)}
          </span>
        ) : null}
      </span>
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
  keepDefault = false,
  wrap = false,
}: {
  readonly keys: readonly string[];
  /** Keep the role everybody has (`member`); only the Quyền tab does. */
  readonly keepDefault?: boolean;
  readonly title: (key: string) => string;
  readonly tone?: (key: string) => IdentityTone;
  readonly max?: number;
  /** A long role name wraps inside its chip: a chip in a table cell is never cut with "…" (rule 22). */
  readonly wrap?: boolean;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const shown = keepDefault ? keys : withoutDefaultRole(keys);
  if (!shown.length)
    return (
      <span className='text-muted-foreground'>{t('userAdmin.noRoles')}</span>
    );
  return (
    <ToneChipList
      label={t('userAdmin.columns.roles')}
      max={max}
      wrap={wrap}
      className={className}
      items={shown.map((key) => ({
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
