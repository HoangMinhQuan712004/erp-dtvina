import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { History, ListFilter } from 'lucide-react';
import { useCallback, useState, type ReactElement } from 'react';
import { useLocation, type To } from 'react-router';
import { cn } from 'cn';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { IconTile } from '#components/icon-tile';
import {
  DetailHeader,
  DetailPane,
  PHONE_QUERY,
  SegmentedFilter,
  TabBody,
  TabToolbar,
  useMediaQuery,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';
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
 * The log toolbar (mục 5) of every Nhật ký that shows the permission trail (a role's, Nhật ký chung, a profile's): time,
 * Loại as grouped buttons, Người làm, and for the shared log Vai trò. Every filter lives in the address, so a reload or a
 * shared link keeps it. While the toolbar is wide enough for them all on one line they stand in it; narrower (a phone, a
 * tablet, a drawer), the time stays and the rest go behind one "Lọc" button with the number of filters on, opening a
 * bottom sheet on a phone and a popover elsewhere (components.md rule 2: the log's first row is never pushed down by
 * its filters). The widths are the toolbar's own, by container query, so a narrow pane on a wide screen folds too.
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
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const kind = kindOf(params);
  const actor = params.get('logActor') ?? '';
  const role = params.get('logRole') ?? '';
  const folded = [kind, actor, withRole ? role : ''].filter(Boolean).length;
  const filtered = Boolean(from || to || folded);
  const roleItems = [
    { value: 'all', label: t('permissionAdmin.trail.anyRole') },
    ...(roles.data?.data ?? []).map((item) => ({
      value: item.key,
      label: title(item.title, item.key),
    })),
  ];
  const clear = () =>
    safeGo(Object.fromEntries(HISTORY_PARAMS.map((key) => [key, undefined])));
  const kindFilter = (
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
  );
  const actorFilter = (
    <UserPicker
      label={t('permissionAdmin.trail.filterActor')}
      placeholder={t('permissionAdmin.trail.filterActor')}
      source='erp/permissions/userOptions'
      clearLabel={t('permissionAdmin.history.clearActor')}
      value={
        actor ? [{ id: actor, name: params.get('logActorName') ?? actor }] : []
      }
      onChange={(picked) => {
        const person = picked[0];
        safeGo({
          logActor: person?.id,
          logActorName: person?.name,
        });
      }}
    />
  );
  const roleFilter = (className: string) => (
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
        className={className}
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
  );
  // The folded filters, one under another with their names; the panel's own buttons clear them or close it.
  const panel = (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-1.5'>
        <span className='text-sm font-medium'>
          {t('permissionAdmin.history.kind')}
        </span>
        {kindFilter}
      </div>
      <div className='flex flex-col gap-1.5'>
        <span className='text-sm font-medium'>
          {t('permissionAdmin.trail.filterActor')}
        </span>
        {actorFilter}
      </div>
      {withRole ? (
        <div className='flex flex-col gap-1.5'>
          <span className='text-sm font-medium'>
            {t('permissionAdmin.trail.filterRole')}
          </span>
          {roleFilter('w-full')}
        </div>
      ) : null}
      <div className='flex justify-end gap-2'>
        {folded ? (
          <Button
            variant='ghost'
            onClick={() =>
              safeGo({
                logKind: undefined,
                logActor: undefined,
                logActorName: undefined,
                ...(withRole ? { logRole: undefined } : {}),
              })
            }
          >
            {t('permissionAdmin.trail.clear')}
          </Button>
        ) : null}
        <Button onClick={() => setOpen(false)}>
          {t('permissionAdmin.trail.done')}
        </Button>
      </div>
    </div>
  );
  const filterLabel = folded
    ? t('permissionAdmin.trail.filterOn', { count: folded })
    : t('permissionAdmin.trail.filter');
  const filterButton = (
    <Button
      variant='outline'
      aria-label={filterLabel}
      className={cn(folded && 'border-primary/40 text-primary')}
    />
  );
  const filterContent = (
    <>
      <ListFilter aria-hidden />
      {t('permissionAdmin.trail.filter')}
      {folded ? (
        <span className='rounded-sm bg-primary px-1.5 text-xs leading-5 text-primary-foreground tabular-nums'>
          {folded}
        </span>
      ) : null}
    </>
  );
  return (
    <TabToolbar className='@container/log'>
      <div className='flex w-full flex-wrap items-center gap-2'>
        <DateRangeField
          className='min-w-0 flex-1 sm:w-56 sm:flex-none'
          label={t('permissionAdmin.trail.range')}
          from={from}
          to={to}
          presets={presets}
          onChange={(start, end) =>
            safeGo({ from: start || undefined, to: end || undefined })
          }
        />
        {/* Wide enough: every filter on the line. */}
        <div
          className={cn(
            'hidden items-center gap-2',
            withRole ? '@min-[66rem]/log:flex' : '@min-[50rem]/log:flex',
          )}
        >
          {kindFilter}
          <div className='w-48'>{actorFilter}</div>
          {withRole ? roleFilter('w-48') : null}
        </div>
        {/* Narrower: "Lọc" with the number on, the panel only while open. */}
        <div
          className={
            withRole ? '@min-[66rem]/log:hidden' : '@min-[50rem]/log:hidden'
          }
        >
          {phone ? (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={filterButton}>{filterContent}</SheetTrigger>
              <SheetContent
                side='bottom'
                className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
              >
                <SheetHeader className='p-0 pb-4'>
                  <SheetTitle>{t('permissionAdmin.trail.filters')}</SheetTitle>
                </SheetHeader>
                {open ? panel : null}
              </SheetContent>
            </Sheet>
          ) : (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger render={filterButton}>
                {filterContent}
              </PopoverTrigger>
              <PopoverContent
                align='start'
                aria-label={t('permissionAdmin.trail.filters')}
                className='w-[min(26rem,calc(100vw-2rem))]'
              >
                {open ? panel : null}
              </PopoverContent>
            </Popover>
          )}
        </div>
        {filtered ? (
          <Button variant='ghost' onClick={clear}>
            {t('permissionAdmin.trail.clear')}
          </Button>
        ) : null}
      </div>
    </TabToolbar>
  );
}

/**
 * Where a line of Vai trò's Nhật ký opens its "Chi tiết thao tác": the audit drawer declared under this page
 * (`settingsPermissionAuditEvent`), over the role and tab in view, its address kept. A reader without the audit's
 * read right gets no link: the lines stay plain text.
 */
function useEventTo(): ((eventId: string) => To) | undefined {
  const location = useLocation();
  const canAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const to = useCallback(
    (eventId: string): To => ({
      pathname: `log/${encodeURIComponent(eventId)}`,
      search: location.search,
    }),
    [location.search],
  );
  return canAudit ? to : undefined;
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
  const eventTo = useEventTo();
  return (
    <>
      <HistoryToolbar params={params} safeGo={safeGo} withRole={false} />
      <TabBody>
        <PermissionHistory
          query={queryOf(params, roleKey)}
          eventTo={eventTo}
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
  const eventTo = useEventTo();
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
          eventTo={eventTo}
          emptyMessage={
            anyFilter(params) ? t('permissionAdmin.trail.noMatch') : undefined
          }
        />
      </TabBody>
    </DetailPane>
  );
}
