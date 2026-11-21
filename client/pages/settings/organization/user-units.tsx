import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { StatusBadge } from '#components/status-badge';

import { useSettingsData } from '../hooks.js';
import { ORG_SETTINGS } from './model.js';

interface UnitRef {
  readonly id: string;
  readonly title: string;
}

interface UserUnitsResponse {
  readonly data: {
    readonly position: 'head' | 'deputy' | 'staff' | null;
    readonly primaryUnitId: string | null;
    readonly units: readonly (UnitRef & {
      readonly isPrimary: boolean;
      readonly effective: boolean;
    })[];
    readonly headOf: readonly UnitRef[];
    readonly deputyOf: readonly UnitRef[];
  };
}

/** A plain check rather than a type guard, so the declared element types survive. */
const isList = (value: unknown): boolean => Array.isArray(value);

const join = (units: readonly UnitRef[]) =>
  units.map((unit) => unit.title).join(', ');

/**
 * The "Units" section of the user drawer (organization.md, "Giao diện"): which units a person belongs to, which they
 * head or deputise, and the position derived from that. Read only here; changes happen on the Organisation page, which
 * needs "Organisation: edit".
 */
export function UserUnits({
  userId,
}: {
  readonly userId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const canEdit = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  const request = useSettingsData<UserUnitsResponse>(
    `org/users/${encodeURIComponent(userId)}`,
  );
  // Without access to the organisation the section stays out of the way instead of showing an error.
  // A section of someone else's form: an unexpected answer hides it rather than breaking the form.
  const data = request.data?.data;
  if (
    !data ||
    !isList(data.units) ||
    !isList(data.headOf) ||
    !isList(data.deputyOf)
  )
    return null;
  const { position, primaryUnitId, units, headOf, deputyOf } = data;
  // The link opens the primary unit's members, where the membership is edited.
  const focus = primaryUnitId ?? units[0]?.id;
  return (
    <section
      aria-labelledby={`user-units-${userId}`}
      className='flex flex-col gap-2 rounded-lg border p-3'
    >
      <div className='flex items-center justify-between gap-2'>
        <h3 id={`user-units-${userId}`} className='text-sm font-medium'>
          {t('org.user.section')}
        </h3>
        {position ? (
          <StatusBadge tone='info'>
            {t(`org.user.positions.${position}`)}
          </StatusBadge>
        ) : null}
      </div>
      {!units.length && !headOf.length && !deputyOf.length ? (
        <p className='text-sm text-muted-foreground'>{t('org.user.none')}</p>
      ) : (
        <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
          {units.length ? (
            <>
              <dt className='text-muted-foreground'>{t('org.user.units')}</dt>
              <dd className='flex flex-wrap gap-1'>
                {units.map((unit) => (
                  <span
                    key={unit.id}
                    className='inline-flex items-center gap-1'
                  >
                    <span
                      className={
                        unit.effective ? undefined : 'text-muted-foreground'
                      }
                    >
                      {unit.title}
                    </span>
                    {unit.isPrimary ? (
                      <StatusBadge tone='neutral'>
                        {t('org.user.primary')}
                      </StatusBadge>
                    ) : null}
                    {!unit.effective ? (
                      <StatusBadge tone='neutral'>
                        {t('org.user.off')}
                      </StatusBadge>
                    ) : null}
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          {headOf.length ? (
            <>
              <dt className='text-muted-foreground'>{t('org.user.headOf')}</dt>
              <dd>{join(headOf)}</dd>
            </>
          ) : null}
          {deputyOf.length ? (
            <>
              <dt className='text-muted-foreground'>
                {t('org.user.deputyOf')}
              </dt>
              <dd>{join(deputyOf)}</dd>
            </>
          ) : null}
        </dl>
      )}
      {canEdit ? (
        <Link
          to={
            focus
              ? `/settings/organization?unit=${encodeURIComponent(focus)}&tab=members`
              : '/settings/organization'
          }
          className='text-sm text-primary underline-offset-4 hover:underline'
        >
          {t('org.user.manage')}
        </Link>
      ) : null}
    </section>
  );
}
