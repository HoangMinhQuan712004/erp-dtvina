import { useTranslation } from '@nocobase/i18n/client';
import { Workflow } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';

import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Skeleton } from '#components/ui/skeleton';
import { foldSearchText } from '#lib/search-text';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { typeLook } from './design-icons.js';
import { PROCESS_TONE } from './data.js';
import { useFlowRows, type FlowRow } from './flow/data.js';
import { fieldLabel } from '#components/approval/field-label';

/**
 * Tab "Luồng duyệt" (docs/design/luong-duyet-dag.md, 5.1; mock-v2 01 to 03): every document type in one table grouped by
 * subsystem, with who approves in a line and the findings of the checker. A row opens the type's flow page. The
 * summary of each flow comes with the list (`GET /process/types`, three statements for all types), no query per row.
 */
export default function ProcessDefinitionsPage(): ReactElement {
  const { t } = useTranslation();
  const types = useFlowRows();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<'all' | 'active' | 'posted' | 'errors'>('all');
  const items = types.data?.data;
  const folded = foldSearchText(query.trim());
  const needs = (item: FlowRow): boolean =>
    Boolean(item.flow?.active && item.flow.steps > 0);
  const rows = useMemo(() => {
    const shown = (items ?? []).filter(
      (item) =>
        (only === 'all' ||
          (only === 'errors'
            ? (item.flow?.issues.errors ?? 0) > 0
            : (only === 'active') === needs(item))) &&
        (!folded ||
          foldSearchText(
            `${t(item.title, { defaultValue: item.type })} ${item.type}`,
          ).includes(folded)),
    );
    const order = [...new Set(shown.map((item) => item.subsystem || '-'))];
    return [...shown].sort(
      (a, b) =>
        order.indexOf(a.subsystem || '-') - order.indexOf(b.subsystem || '-'),
    );
  }, [items, folded, only, t]);
  const activeCount = (items ?? []).filter(needs).length;
  const postedCount = (items ?? []).length - activeCount;
  const errorCount = (items ?? []).filter(
    (item) => (item.flow?.issues.errors ?? 0) > 0,
  ).length;

  const open = (type: string): void =>
    void navigate({
      pathname: encodeURIComponent(type),
      search: location.search,
    });

  const whoLine = (item: FlowRow): string => {
    const flow = item.flow;
    if (!flow || !needs(item)) return '';
    if (flow.summary.kind === 'branched')
      return t('luongDuyet.list.branched', {
        field: flow.summary.field
          ? fieldLabel(
              {
                name: flow.summary.field,
                title: flow.summary.fieldTitle ?? flow.summary.field,
              },
              t,
            )
          : t('luongDuyet.list.conditionWord'),
        n: flow.summary.branches,
      });
    return flow.summary.titles.join(' › ');
  };

  const columns = useMemo<ColumnDef<FlowRow>[]>(
    () => [
      {
        id: 'type',
        accessorFn: (item) => t(item.title, { defaultValue: item.type }),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('quyTrinh7.list.type')} />
        ),
        meta: { label: t('quyTrinh7.list.type'), wrap: true, minWidth: 200 },
        enableHiding: false,
        cell: ({ row }) => (
          <span className='flex min-w-0 items-center gap-2 whitespace-normal'>
            <IconTile
              icon={typeLook(row.original.subsystem).icon}
              tone={typeLook(row.original.subsystem).tone}
              size={24}
            />
            <span className='font-medium wrap-anywhere'>
              {t(row.original.title, { defaultValue: row.original.type })}
            </span>
          </span>
        ),
      },
      {
        id: 'approval',
        accessorFn: (item) => (needs(item) ? 1 : 0),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('quyTrinh7.list.approval')} />
        ),
        meta: { label: t('quyTrinh7.list.approval'), fitWidth: 130 },
        cell: ({ row }) => (
          <StatusBadge tone={needs(row.original) ? 'info' : 'neutral'} size='sm' dot={false}>
            {needs(row.original) ? t('quyTrinh7.list.needs') : t('quyTrinh7.list.postNow')}
          </StatusBadge>
        ),
      },
      {
        id: 'flow',
        accessorFn: whoLine,
        header: t('luongDuyet.list.who'),
        meta: { label: t('luongDuyet.list.who'), wrap: true, minWidth: 220, fitWidth: 360 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal text-muted-foreground wrap-anywhere'>
            {whoLine(row.original)}
          </span>
        ),
      },
      {
        id: 'issues',
        accessorFn: (item) => item.flow?.issues.errors ?? 0,
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('luongDuyet.list.check')} />
        ),
        meta: { label: t('luongDuyet.list.check'), fitWidth: 140 },
        cell: ({ row }) => {
          const found = row.original.flow?.issues;
          if (!found || (found.errors === 0 && found.warnings === 0)) return null;
          return (
            <StatusBadge tone={found.errors ? 'danger' : 'warning'} size='sm' dot={false}>
              {found.errors
                ? t('luongDuyet.list.errors', { count: found.errors })
                : t('luongDuyet.list.warnings', { count: found.warnings })}
            </StatusBadge>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `whoLine` and `needs` read only `t`.
    [t],
  );

  return (
    <SettingsModulePage>
      {types.error && !items ? (
        <SettingsError error={types.error} retry={types.reload} />
      ) : !items ? (
        <Skeleton className='h-96 w-full' aria-busy='true' />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Workflow}
          tone={PROCESS_TONE}
          title={t('process.admin.definitions.emptyTitle')}
          description={t('process.admin.definitions.emptyDescription')}
        />
      ) : (
        <DataTable<FlowRow>
          tableId='settings.process.flows'
          columns={columns}
          data={rows}
          getRowId={(item) => item.type}
          pagination={false}
          onRowClick={(row) => open(row.original.type)}
          search={
            <div className='w-full sm:w-72'>
              <DataTableSearch
                value={query}
                onSearch={setQuery}
                label={t('chungTu.process.search')}
                placeholder={t('chungTu.process.search')}
              />
            </div>
          }
          toolbar={() => (
            <SegmentedButtons
              value={only}
              ariaLabel={t('quyTrinh6.filter.label')}
              options={[
                { value: 'all', label: t('quyTrinh6.filter.all') },
                {
                  value: 'active',
                  label: `${t('quyTrinh6.filter.active')} ${activeCount}`,
                },
                {
                  value: 'posted',
                  label: `${t('quyTrinh7.list.only')} ${postedCount}`,
                },
                ...(errorCount
                  ? [
                      {
                        value: 'errors' as const,
                        label: `${t('luongDuyet.list.withErrors')} ${errorCount}`,
                      },
                    ]
                  : []),
              ]}
              onChange={setOnly}
            />
          )}
          groups={{
            by: (item) => item.subsystem || '-',
            head: (key, list) => {
              const look = typeLook(key);
              const label = (
                <span className='flex items-center gap-2'>
                  <IconTile icon={look.icon} tone={look.tone} size={24} />
                  {t(`docs.subsystems.${key}`, { defaultValue: key === '-' ? '' : key })}
                  <span className='font-normal text-muted-foreground'>
                    {t('quyTrinh7.list.types', { count: list.length })}
                  </span>
                </span>
              );
              return [
                {
                  key: `group-${key}`,
                  tone: 'group',
                  label,
                  card: (
                    <span className='flex items-center gap-2 px-1 pt-2 text-sm font-semibold'>
                      {label}
                    </span>
                  ),
                },
              ];
            },
          }}
          emptyState={
            <p className='py-6 text-center text-sm text-muted-foreground'>
              {t('process.admin.definitions.noMatch', { query })}
            </p>
          }
          renderCard={(row) => {
            const item = row.original;
            return (
              <div
                role='button'
                tabIndex={0}
                onClick={() => open(item.type)}
                onKeyDown={(event) => event.key === 'Enter' && open(item.type)}
                className='flex min-h-11 flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-[13px]'
              >
                <span className='flex items-center justify-between gap-2'>
                  <span className='font-medium wrap-anywhere'>
                    {t(item.title, { defaultValue: item.type })}
                  </span>
                  <StatusBadge tone={needs(item) ? 'info' : 'neutral'} size='sm' dot={false}>
                    {needs(item) ? t('quyTrinh7.list.needs') : t('quyTrinh7.list.postNow')}
                  </StatusBadge>
                </span>
                {needs(item) ? (
                  <span className='text-muted-foreground wrap-anywhere'>{whoLine(item)}</span>
                ) : null}
              </div>
            );
          }}
        />
      )}
    </SettingsModulePage>
  );
}
