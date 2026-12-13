import { useTranslation } from '@nocobase/i18n/client';
import { Workflow } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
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
import {
  PROCESS_TONE,
  useProcessTypes,
  type ProcessTypeSummary,
} from './data.js';

/**
 * Tab "Theo loại chứng từ" (storage/ui-workflow/vong-3/quy-trinh-danh-so, v2/01): every document type in one dense
 * table grouped by subsystem. A type that needs approval shows who approves, case by case, in sub-rows; one that is
 * posted at once says so. A row opens the type's flow in a drawer over the table.
 */
export default function ProcessDefinitionsPage(): ReactElement {
  const { t } = useTranslation();
  const types = useProcessTypes();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<'all' | 'active' | 'posted'>('all');
  const items = types.data?.data;
  const folded = foldSearchText(query.trim());
  const rows = useMemo(() => {
    const shown = (items ?? []).filter(
      (item) =>
        (only === 'all' || (only === 'active') === Boolean(item.stepCount)) &&
        (!folded ||
          foldSearchText(
            `${t(item.title, { defaultValue: item.type })} ${item.type}`,
          ).includes(folded)),
    );
    // Rows of one subsystem stand together, in the order the subsystems first appear.
    const order = [...new Set(shown.map((item) => item.subsystem || '-'))];
    return [...shown].sort(
      (a, b) =>
        order.indexOf(a.subsystem || '-') - order.indexOf(b.subsystem || '-'),
    );
  }, [items, folded, only, t]);
  const activeCount = (items ?? []).filter((item) => item.stepCount).length;
  const postedCount = (items ?? []).length - activeCount;
  const anyWaiting = (items ?? []).some((item) => item.waitingCount);

  const open = (type: string): void =>
    void navigate({
      pathname: encodeURIComponent(type),
      search: location.search,
    });

  const columns = useMemo<ColumnDef<ProcessTypeSummary>[]>(
    () => [
      {
        id: 'type',
        accessorFn: (item) => t(item.title, { defaultValue: item.type }),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('quyTrinh7.list.type')}
          />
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
        accessorFn: (item) => (item.stepCount ? 1 : 0),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('quyTrinh7.list.approval')}
          />
        ),
        meta: { label: t('quyTrinh7.list.approval'), fitWidth: 130 },
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.stepCount ? 'info' : 'neutral'}
            size='sm'
            dot={false}
          >
            {row.original.stepCount
              ? t('quyTrinh7.list.needs')
              : t('quyTrinh7.list.postNow')}
          </StatusBadge>
        ),
      },
      {
        id: 'flow',
        accessorFn: (item) => (item.approvers ?? []).join(' › '),
        header: t('quyTrinh7.list.flow'),
        meta: {
          label: t('quyTrinh7.list.flow'),
          wrap: true,
          minWidth: 220,
          fitWidth: 320,
        },
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          if (!item.stepCount) return null;
          const flows = item.flows ?? [];
          const cases = flows.filter((flow) => !flow.isDefault);
          const rest = flows.find((flow) => flow.isDefault);
          if (cases.length === 0)
            return (
              <span className='text-muted-foreground whitespace-normal wrap-anywhere'>
                {(rest?.approvers ?? item.approvers ?? []).join(' › ')}
              </span>
            );
          // A type with cases shows each case under the other: its title, then who approves.
          return (
            <span className='flex min-w-0 flex-col whitespace-normal'>
              {[...cases, ...(rest ? [rest] : [])].map((flow, index) => (
                <span key={flow.id} className='flex min-w-0 flex-col'>
                  <span className='text-muted-foreground text-xs wrap-anywhere'>
                    {flow.isDefault
                      ? t('quyTrinh7.list.rest')
                      : t('quyTrinh7.list.caseTitle', {
                          n: index + 1,
                          title: flow.title,
                        })}
                  </span>
                  <span className='wrap-anywhere'>
                    {flow.approvers.join(' › ')}
                  </span>
                </span>
              ))}
            </span>
          );
        },
      },
      ...(anyWaiting
        ? [
            {
              id: 'waiting',
              accessorFn: (item) => item.waitingCount ?? 0,
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('quyTrinh7.list.waiting')}
                />
              ),
              meta: {
                label: t('quyTrinh7.list.waiting'),
                align: 'end' as const,
                fitWidth: 100,
              },
              cell: ({ row }) => (
                <span className='tabular-nums'>
                  {row.original.waitingCount
                    ? row.original.waitingCount.toLocaleString()
                    : ''}
                </span>
              ),
            } satisfies ColumnDef<ProcessTypeSummary>,
          ]
        : []),
    ],
    [t, anyWaiting],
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
        <DataTable<ProcessTypeSummary>
          tableId='settings.process.definitions'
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
                  label: (
                    <span className='inline-flex items-baseline gap-1.5'>
                      {t('quyTrinh6.filter.active')}
                      <span className='tabular-nums opacity-70'>
                        {activeCount}
                      </span>
                    </span>
                  ),
                },
                {
                  value: 'posted',
                  label: (
                    <span className='inline-flex items-baseline gap-1.5'>
                      {t('quyTrinh7.list.only')}
                      <span className='tabular-nums opacity-70'>
                        {postedCount}
                      </span>
                    </span>
                  ),
                },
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
                  {t(`docs.subsystems.${key}`, {
                    defaultValue: key === '-' ? '' : key,
                  })}
                  <span className='text-muted-foreground font-normal'>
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
            <p className='text-muted-foreground py-6 text-center text-sm'>
              {t('process.admin.definitions.noMatch', { query })}
            </p>
          }
          renderCard={(row) => {
            const item = row.original;
            const flows = (item.flows ?? []).filter((flow) => !flow.isDefault);
            return (
              <div
                role='button'
                tabIndex={0}
                onClick={() => open(item.type)}
                onKeyDown={(event) => event.key === 'Enter' && open(item.type)}
                className='bg-card flex min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-[13px]'
              >
                <span className='flex items-center justify-between gap-2'>
                  <span className='font-medium wrap-anywhere'>
                    {t(item.title, { defaultValue: item.type })}
                  </span>
                  <StatusBadge
                    tone={item.stepCount ? 'info' : 'neutral'}
                    size='sm'
                    dot={false}
                  >
                    {item.stepCount
                      ? t('quyTrinh7.list.needs')
                      : t('quyTrinh7.list.postNow')}
                  </StatusBadge>
                </span>
                {item.stepCount && flows.length === 0 ? (
                  <span className='text-muted-foreground wrap-anywhere'>
                    {(item.approvers ?? []).join(' › ')}
                  </span>
                ) : null}
                {item.waitingCount ? (
                  <span className='text-muted-foreground tabular-nums'>
                    {item.waitingCount.toLocaleString()}
                  </span>
                ) : null}
              </div>
            );
          }}
        />
      )}
      <Outlet context={{ reloadTypes: types.reload }} />
    </SettingsModulePage>
  );
}
