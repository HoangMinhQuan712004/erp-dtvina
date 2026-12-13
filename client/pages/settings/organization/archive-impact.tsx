import { useTranslation } from '@nocobase/i18n/client';
import {
  NetworkIcon,
  ShieldCheckIcon,
  UsersIcon,
  WorkflowIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';

import { useRoles, useTitle } from '../permissions/data.js';
import type { ArchiveImpact } from './model.js';

/** Roles named in the dialog; the rest are counted ("và 2 vai trò khác"). */
const ROLES_NAMED = 2;

/**
 * What archiving a unit would stop, as rows the person reads before pressing the button (storage/ui-workflow/vong-3/
 * cai-dat-5-man-v2, 02-luu-tru): who leaves the unit and who falls into "Người chưa có đơn vị", who loses a role that
 * came only through the unit, and the steps that would have nobody to receive their work. A row exists only when its
 * number is above zero. Role names come from the roles list when the viewer may read it, else the key stands.
 */
export function ArchiveImpactRows({
  impact,
  unitTitle,
}: {
  readonly impact: ArchiveImpact;
  /** The unit's title when one unit is asked about; many units read "các đơn vị này". */
  readonly unitTitle?: string;
}): ReactElement {
  const { t } = useTranslation();
  const roles = useRoles();
  const titleOf = useTitle();
  const named = useMemo(() => {
    const byKey = new Map<string, number>();
    for (const role of impact.roleLosses.roles)
      byKey.set(role.key, (byKey.get(role.key) ?? 0) + role.people);
    const titles = new Map(
      (roles.data?.data ?? []).map((role) => [
        role.key,
        titleOf(role.title, role.key),
      ]),
    );
    return [...byKey]
      .sort((a, b) => b[1] - a[1])
      .map(([key, people]) => ({ name: titles.get(key) ?? key, people }));
  }, [impact.roleLosses.roles, roles.data, titleOf]);
  const unit = unitTitle ?? t('org.archive.rows.theseUnits');
  const rows: { key: string; icon: LucideIcon; body: ReactNode }[] = [];
  if (impact.units > 0)
    rows.push({
      key: 'units',
      icon: NetworkIcon,
      body: t('org.archive.rows.units', { count: impact.units }),
    });
  if (impact.people > 0)
    rows.push({
      key: 'people',
      icon: UsersIcon,
      body: (
        <>
          {t('org.archive.rows.people', { count: impact.people, unit })}
          {impact.noUnit > 0
            ? ` ${t('org.archive.rows.noUnit', { count: impact.noUnit })}`
            : ''}
        </>
      ),
    });
  for (const role of named.slice(0, ROLES_NAMED))
    rows.push({
      key: `role:${role.name}`,
      icon: ShieldCheckIcon,
      body: t('org.archive.rows.role', { role: role.name, count: role.people }),
    });
  if (named.length > ROLES_NAMED)
    rows.push({
      key: 'rolesMore',
      icon: ShieldCheckIcon,
      body: t('org.archive.rows.rolesMore', {
        count: named.length - ROLES_NAMED,
      }),
    });
  if (impact.steps.count > 0) {
    // Each step by name, "Bán hàng › Lập đơn bán từ báo giá"; the rest are counted.
    const names = impact.steps.items
      .map(
        (item) =>
          `${t(item.typeTitle, { defaultValue: item.typeTitle })} › ${t(item.title, { defaultValue: item.title })}`,
      )
      .join('; ');
    rows.push({
      key: 'steps',
      icon: WorkflowIcon,
      body: !names
        ? t('org.archive.rows.steps', { count: impact.steps.count })
        : impact.steps.more > 0
          ? t('org.archive.rows.stepsNamedMore', {
              count: impact.steps.count,
              names,
              more: impact.steps.more,
            })
          : t('org.archive.rows.stepsNamed', {
              count: impact.steps.count,
              names,
            }),
    });
  }
  if (!rows.length)
    return (
      <span data-slot='archive-impact' className='text-muted-foreground'>
        {t('org.archive.rows.none')}
      </span>
    );
  return (
    <ul
      data-slot='archive-impact'
      className='flex flex-col divide-y rounded-lg border'
    >
      {rows.map((row) => (
        <li key={row.key} className='flex items-start gap-2.5 px-3 py-2.5'>
          <row.icon
            aria-hidden
            className='mt-0.5 size-4 shrink-0 text-muted-foreground'
          />
          <span className='min-w-0'>{row.body}</span>
        </li>
      ))}
    </ul>
  );
}
