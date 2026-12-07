import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheckIcon } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import type { IdentityTone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { useListData } from '#hooks/use-list-data';

import { roleTone, useTitle } from '../permissions/data.js';
import type { OrgPerson, UnitRole } from './model.js';
import { useProfileLink } from '../user-admin/profile-link.js';

const ROLES_SETTINGS = {
  type: 'settings',
  id: 'authorization.permission-sets',
} as const;

export interface UnitRoleChip {
  readonly key: string;
  readonly name: string;
  readonly tone: IdentityTone;
  readonly everyone: boolean;
}

/**
 * The roles a unit gives its members (`GET /erp/permissions/units/:unitId/roles`, readable with the Organisation view),
 * named and coloured; undefined while loading or when the read failed.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the hook and the chips that show its answer belong together
export function useUnitRoles(
  unitId: string,
): readonly UnitRoleChip[] | undefined {
  const title = useTitle();
  const request = useListData<{ data: { held: readonly UnitRole[] } }>(
    `erp/permissions/units/${encodeURIComponent(unitId)}/roles`,
  );
  const held = request.data?.data.held;
  return useMemo(
    () =>
      held?.map((role) => ({
        key: role.key,
        name: title(role.title, role.key),
        tone: roleTone(role),
        everyone: role.everyone === true,
      })),
    [held, title],
  );
}

/** The roles as chips, each linked to where it is given (Vai trò › Người nhận) when the viewer may open Roles. */
export function RoleChips({
  roles,
}: {
  readonly roles: readonly UnitRoleChip[];
}): ReactElement {
  const { t } = useTranslation();
  const canOpen = useCan({ resource: ROLES_SETTINGS, action: 'read' }).can;
  return (
    <span className='inline-flex flex-wrap items-center gap-1'>
      {roles.map((role) => {
        const chip = (
          <ToneChip tone={role.tone} icon={ShieldCheckIcon}>
            {role.name}
          </ToneChip>
        );
        return canOpen ? (
          <Link
            key={role.key}
            to={{
              pathname: '/settings/permissions',
              search: `?role=${encodeURIComponent(role.key)}&sub=assignees`,
            }}
            aria-label={t('org.overview.openRole', { role: role.name })}
            className='inline-flex rounded-sm pointer-coarse:-my-2.5 pointer-coarse:py-2.5'
          >
            {chip}
          </Link>
        ) : (
          <span key={role.key}>{chip}</span>
        );
      })}
    </span>
  );
}

/** Parts of a unit's detail shared by its tabs. */

/** A block of the detail: framed on all four sides, its title with a 24px tile (visual-language.md, "Thẻ khối"). */
export function Block({
  icon,
  tone,
  title,
  count,
  action,
  children,
}: {
  readonly icon: Parameters<typeof IconTile>[0]['icon'];
  readonly tone: Parameters<typeof IconTile>[0]['tone'];
  readonly title: string;
  readonly count?: number;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3 rounded-xl border p-3 sm:p-4'>
      <div className='flex items-center gap-2'>
        <IconTile icon={icon} tone={tone} size={24} />
        <h3 className='flex-1 text-sm font-semibold'>
          {title}
          {count !== undefined ? (
            <span className='ml-1.5 font-normal text-muted-foreground tabular-nums'>
              {count}
            </span>
          ) : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A head, a deputy or a dispatcher: avatar, name, what they are here. */
export function PersonCard({
  person,
  role,
}: {
  readonly person: OrgPerson;
  readonly role: string;
}): ReactElement {
  const profileLink = useProfileLink();
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  return (
    <div className='flex min-w-0 items-center gap-3 rounded-lg border p-3'>
      <PersonAvatar id={person.id} name={person.name} size={40} decorative />
      <span className='flex min-w-0 flex-col'>
        {canReadUsers ? (
          <RecordLink to={profileLink(person.id)} className='wrap-anywhere'>
            {person.name}
          </RecordLink>
        ) : (
          <span className='truncate font-medium'>{person.name}</span>
        )}
        <span className='text-xs text-muted-foreground'>{role}</span>
      </span>
    </div>
  );
}
