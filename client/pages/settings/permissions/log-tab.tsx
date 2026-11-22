import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { dayBoundary } from '../audit/model.js';
import {
  useAdminItems,
  useAdminLabel,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import type { PageControls } from './index.js';
import { TrailList } from './trail.js';

/**
 * Nhật ký đổi quyền (permissions.md, mục 7): every role change, assignment and organisation change that moves
 * permissions, newest first. Filters live in the address (`logRole`, `from`, `to`) like the audit page's; dates use
 * the shared `DateRangeField`, the advanced filter's range panel.
 */
export function LogTab({ params, safeGo }: PageControls): ReactElement {
  const { t } = useTranslation();
  // Administration grants (the user accounts item among them) read by their titles, as in a role's own history.
  const adminLabel = useAdminLabel(useAdminItems().items);
  const title = useTitle();
  const roles = useRoles();
  const catalog = useCatalog();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const role = params.get('logRole') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const filtered = Boolean(role || from || to);
  const typeTitle = useMemo(() => {
    const types = new Map(
      (catalog.data?.data.types ?? []).map((type) => [type.key, type.title]),
    );
    return (key: string) => {
      const value = types.get(key);
      return value ? t(value, { defaultValue: value }) : key;
    };
  }, [catalog.data, t]);
  const items = [
    { value: 'all', label: t('permissionAdmin.trail.anyRole') },
    ...(roles.data?.data ?? []).map((item) => ({
      value: item.key,
      label: title(item.title, item.key),
    })),
  ];

  return (
    <div className='flex flex-col gap-4'>
      {/* One row of filters like every list's toolbar (UI redesign 2026-11-21): no labels above the fields, each
          field naming itself, and day fields that read day/month/year in the viewer's language. */}
      <div className='flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center'>
        <Select
          items={items}
          value={role || 'all'}
          onValueChange={(next) =>
            safeGo({
              logRole: next && next !== 'all' ? String(next) : undefined,
            })
          }
        >
          <SelectTrigger
            aria-label={t('permissionAdmin.trail.filterRole')}
            className='w-full sm:w-56'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* The day range of every page with a calendar (date-range-panel.tsx, 2026-11-22): ready-made ranges, typed
            dd/mm/yyyy and two months, in one field instead of a "From" and a "To". */}
        <DateRangeField
          className='w-full sm:w-64'
          label={t('permissionAdmin.trail.range')}
          from={from}
          to={to}
          presets={presets}
          onChange={(start, end) =>
            safeGo({ from: start || undefined, to: end || undefined })
          }
        />
        {filtered ? (
          <Button
            variant='ghost'
            className='self-start sm:self-auto'
            onClick={() =>
              safeGo({ logRole: undefined, from: undefined, to: undefined })
            }
          >
            {t('permissionAdmin.trail.clear')}
          </Button>
        ) : null}
      </div>
      <TrailList
        query={{
          role: role || undefined,
          from: dayBoundary(from, false),
          to: dayBoundary(to, true),
        }}
        typeTitle={typeTitle}
        adminLabel={adminLabel}
        emptyMessage={filtered ? t('permissionAdmin.trail.noMatch') : undefined}
      />
    </div>
  );
}
