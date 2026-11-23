import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { InboxIcon, ShieldCheckIcon, UserRoundCogIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { UnitIntake } from '#components/assignment/model';
import type { IdentityTone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { roleTone, useTitle } from '../permissions/data.js';
import type { Title } from '../permissions/model.js';
import { Block, PersonCard } from './detail-parts.js';
import type { DetailTab, OrgUnitRow } from './model.js';

interface UnitRoles {
  readonly held: readonly {
    readonly key: string;
    readonly title: Title;
    readonly tone: string | null;
    readonly everyone: boolean;
  }[];
}

const ROLES = {
  type: 'settings',
  id: 'authorization.permission-sets',
} as const;

/**
 * The read-only parts of a unit's Tổng quan (access-redesign.md, "Tổ chức"): its dispatchers besides the head and
 * deputies (set in Thành viên), the roles its members receive through it (given in Vai trò › Người nhận, each a link
 * there) and how it takes work (set in Nhận việc).
 */
export function UnitOverviewExtras({
  unit,
  tone,
  onTab,
}: {
  readonly unit: OrgUnitRow;
  readonly tone: IdentityTone;
  readonly onTab: (tab: DetailTab) => void;
}): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const canOpenRoles = useCan({ resource: ROLES, action: 'read' }).can;
  // The unit's roles answer to the Organisation read plus the Users "assign-role" today (organization.md); without it
  // the block stays out of the way.
  const canReadRoles = useCan({
    resource: { type: 'user', id: '*' },
    action: 'assign-role',
  }).can;
  const intake = useListData<{ data: UnitIntake }>(
    `work/units/${encodeURIComponent(unit.id)}/intake`,
  );
  const roles = useListData<{ data: UnitRoles }>(
    `erp/permissions/units/${encodeURIComponent(unit.id)}/roles`,
    { active: canReadRoles },
  );
  const dispatchers = (intake.data?.data.dispatchers ?? []).filter(
    (person) => !person.default,
  );
  const mode = intake.data?.data.mode;
  const held = roles.data?.data.held ?? [];

  return (
    <>
      <Block
        icon={UserRoundCogIcon}
        tone={tone}
        title={t('org.overview.dispatchers')}
        count={dispatchers.length}
        action={
          <Button variant='outline' size='sm' onClick={() => onTab('members')}>
            {t('org.overview.editInMembers')}
          </Button>
        }
      >
        <p className='text-sm text-muted-foreground'>
          {t('org.overview.dispatchersHint')}
        </p>
        {dispatchers.length ? (
          <div className='grid gap-2 @xl:grid-cols-2'>
            {dispatchers.map((person) => (
              <PersonCard
                key={person.id}
                person={person}
                role={t('org.positions.names.dispatcher')}
              />
            ))}
          </div>
        ) : null}
      </Block>
      {canReadRoles ? (
        <Block
          icon={ShieldCheckIcon}
          tone={tone}
          title={t('org.overview.roles')}
          count={roles.data ? held.length : undefined}
        >
          <p className='text-sm text-muted-foreground'>
            {t('org.overview.rolesHint')}
          </p>
          {held.length ? (
            <ul className='flex flex-wrap gap-2'>
              {held.map((role) => {
                const name = title(role.title, role.key);
                const chip = (
                  <ToneChip tone={roleTone(role)} icon={ShieldCheckIcon}>
                    {name}
                  </ToneChip>
                );
                return (
                  <li key={role.key} className='flex items-center gap-1'>
                    {canOpenRoles ? (
                      <Link
                        to={{
                          pathname: '/settings/permissions',
                          search: `?role=${encodeURIComponent(role.key)}&sub=assignees`,
                        }}
                        aria-label={t('org.overview.openRole', { role: name })}
                        className='inline-flex min-h-11 items-center rounded-sm md:min-h-0'
                      >
                        {chip}
                      </Link>
                    ) : (
                      chip
                    )}
                    {role.everyone ? (
                      <span className='text-xs text-muted-foreground'>
                        {t('permissionAdmin.via.everyone')}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : roles.data ? (
            <p className='text-sm text-muted-foreground'>
              {t('org.overview.noRoles')}
            </p>
          ) : null}
        </Block>
      ) : null}
      <Block
        icon={InboxIcon}
        tone={tone}
        title={t('org.overview.intake')}
        action={
          <Button variant='outline' size='sm' onClick={() => onTab('work')}>
            {t('org.overview.openIntake')}
          </Button>
        }
      >
        {mode ? (
          <p className='text-sm'>
            <span className='font-medium'>
              {t(`assignment.intake.modes.${mode}.title`)}
            </span>
            <span className='text-muted-foreground'>
              {' '}
              {t(`assignment.intake.modes.${mode}.description`)}
            </span>
          </p>
        ) : intake.error ? (
          <p className='text-sm text-muted-foreground'>
            {t('assignment.intake.failed')}
          </p>
        ) : null}
      </Block>
    </>
  );
}
