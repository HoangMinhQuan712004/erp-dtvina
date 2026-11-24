import { useTranslation } from '@nocobase/i18n/client';
import { History } from 'lucide-react';
import type { ReactElement } from 'react';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { IconTile } from '#components/icon-tile';
import {
  DetailHeader,
  DetailPane,
  SegmentedFilter,
  TabBody,
  TabToolbar,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { dayBoundary } from '../audit/model.js';
import { UserPicker } from '../organization/user-picker.js';
import {
  HISTORY_KINDS,
  HISTORY_PARAMS,
  useRoles,
  useTitle,
  type HistoryKind,
} from './data.js';
import type { Go } from './index.js';
import { PermissionHistory } from './trail.js';

const kindOf = (params: URLSearchParams): HistoryKind | undefined =>
  HISTORY_KINDS.find((kind) => kind === params.get('logKind'));

/**
 * The history toolbar (mục 5): time, Loại as grouped buttons, Người làm, and for the shared history Vai trò. Every
 * filter lives in the address, so a reload or a shared link keeps it.
 */
export function HistoryToolbar({
  params,
  safeGo,
  withRole,
}: {
  readonly params: URLSearchParams;
  readonly safeGo: Go;
  readonly withRole: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const roles = useRoles();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const kind = kindOf(params);
  const actor = params.get('logActor') ?? '';
  const role = params.get('logRole') ?? '';
  const filtered = Boolean(from || to || kind || actor || (withRole && role));
  const roleItems = [
    { value: 'all', label: t('permissionAdmin.trail.anyRole') },
    ...(roles.data?.data ?? []).map((item) => ({
      value: item.key,
      label: title(item.title, item.key),
    })),
  ];
  return (
    <TabToolbar>
      <div className='flex flex-wrap items-center gap-2'>
        <DateRangeField
          className='w-full sm:w-56'
          label={t('permissionAdmin.trail.range')}
          from={from}
          to={to}
          presets={presets}
          onChange={(start, end) =>
            safeGo({ from: start || undefined, to: end || undefined })
          }
        />
        <SegmentedFilter
          label={t('permissionAdmin.history.kind')}
          value={kind ?? 'all'}
          options={[
            { value: 'all', label: t('permissionAdmin.history.all') },
            ...HISTORY_KINDS.map((value) => ({
              value,
              label: t(`permissionAdmin.history.kinds.${value}`),
            })),
          ]}
          onChange={(next) =>
            safeGo({ logKind: next === 'all' ? undefined : next })
          }
        />
        <div className='w-full sm:w-48'>
          <UserPicker
            label={t('permissionAdmin.trail.filterActor')}
            placeholder={t('permissionAdmin.trail.filterActor')}
            source='erp/permissions/userOptions'
            clearLabel={t('permissionAdmin.history.clearActor')}
            value={
              actor
                ? [{ id: actor, name: params.get('logActorName') ?? actor }]
                : []
            }
            onChange={(picked) => {
              const person = picked[0];
              safeGo({
                logActor: person?.id,
                logActorName: person?.name,
              });
            }}
          />
        </div>
        {withRole ? (
          <Select
            items={roleItems}
            value={role || 'all'}
            onValueChange={(next) =>
              safeGo({
                logRole: next && next !== 'all' ? String(next) : undefined,
              })
            }
          >
            <SelectTrigger
              aria-label={t('permissionAdmin.trail.filterRole')}
              className='w-full sm:w-48'
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roleItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {filtered ? (
          <Button
            variant='ghost'
            onClick={() =>
              safeGo(
                Object.fromEntries(
                  HISTORY_PARAMS.map((key) => [key, undefined]),
                ),
              )
            }
          >
            {t('permissionAdmin.trail.clear')}
          </Button>
        ) : null}
      </div>
    </TabToolbar>
  );
}

/** The query of the history for the filters in the address. */
function queryOf(params: URLSearchParams, role?: string) {
  return {
    role: role ?? (params.get('logRole') || undefined),
    kind: kindOf(params),
    actorId: params.get('logActor') || undefined,
    from: dayBoundary(params.get('from') ?? '', false),
    to: dayBoundary(params.get('to') ?? '', true),
  };
}

const anyFilter = (params: URLSearchParams) =>
  HISTORY_PARAMS.some((key) => params.get(key));

/** A role's Lịch sử tab: its own trail, filtered by time, Loại and Người làm. */
export function RoleHistory({
  roleKey,
  params,
  safeGo,
}: {
  readonly roleKey: string;
  readonly params: URLSearchParams;
  readonly safeGo: Go;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <HistoryToolbar params={params} safeGo={safeGo} withRole={false} />
      <TabBody>
        <PermissionHistory
          query={queryOf(params, roleKey)}
          emptyMessage={
            anyFilter(params) ? t('permissionAdmin.trail.noMatch') : undefined
          }
        />
      </TabBody>
    </>
  );
}

/**
 * Lịch sử chung (mục 5): the last entry of the role list, every role's trail with a Vai trò column and filter. It
 * keeps the old address `?tab=log` and needs "Lịch sử quyền: xem".
 */
export function GeneralHistory({
  params,
  safeGo,
}: {
  readonly params: URLSearchParams;
  readonly safeGo: Go;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <DetailPane label={t('permissionAdmin.page.log')}>
      <DetailHeader
        tile={<IconTile icon={History} tone='slate' size={32} />}
        title={t('permissionAdmin.page.log')}
        description={t('permissionAdmin.page.logDescription')}
        switchLabel={t('permissionAdmin.page.switchRole')}
      />
      <HistoryToolbar params={params} safeGo={safeGo} withRole />
      <TabBody>
        <PermissionHistory
          showRole
          query={queryOf(params)}
          emptyMessage={
            anyFilter(params) ? t('permissionAdmin.trail.noMatch') : undefined
          }
        />
      </TabBody>
    </DetailPane>
  );
}
