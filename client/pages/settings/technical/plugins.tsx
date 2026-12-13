import { copyText } from '@nocobase/app-client';
import { usePlugins } from '@nocobase/app-plugin-foundation/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { BlocksIcon, CopyIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CellStack, DataTable, DataTableSearch } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { usePageSearchParams } from '#hooks/use-page-search';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { SettingsError } from '../shared.js';
import { pathOfRoute } from '../system-status/model.js';
import { DetailSheet, Facts, Section } from './detail-sheet.js';
import {
  commandsOf,
  counts,
  dependentsOf,
  halves,
  inFilter,
  matches,
  PLUGIN_WHERE,
  pluginRows,
  reasonsOf,
  type PluginFilter,
  type PluginRow,
  type PluginState,
} from './plugins-model.js';
import { StatusLine } from './status-line.js';

const CHIP: Readonly<
  Record<PluginState, 'completed' | 'returned' | 'paused' | 'review'>
> = {
  enabled: 'completed',
  attention: 'returned',
  disabled: 'paused',
  unknown: 'review',
};

/**
 * System settings › Plugin, as the v3 sketch draws it (docs/design/vong-3-day-dan.md; vong-3/tinh-trang-ai/v3/plugin):
 * one sentence, a search and a filter, then two tables side by side (each a DataTable) with the plugin's Vietnamese
 * name and one line about it, its state, and where in this application its screen is. A row opens a drawer with
 * version, package, what it needs and the commands that turn it on, update or turn it off (the same commands the
 * Foundation plugin's own page gives). The data is the plugin's `usePlugins()`; the page is installed in place of the
 * plugin's by `routeComponentOverrides` (client/route-overrides.ts), so nothing of the plugin's page is copied.
 */
export default function PluginsScreen(): ReactElement {
  const { t } = useTranslation();
  const query = usePlugins();
  const [params, setParams] = usePageSearchParams();
  const [filter, setFilter] = useState<PluginFilter>('all');
  const [search, setSearch] = useState('');
  const tree = useRouteTree();
  const { denied } = useRouteAccess();

  const rows = useMemo(
    () => (query.data ? pluginRows(query.data.data) : []),
    [query.data],
  );
  // The application's own Vietnamese name and line; a plugin it has not named shows what the plugin declares.
  const titleOf = (row: PluginRow): string =>
    t(`technical.plugins.v3.names.${row.slug}.title`, {
      defaultValue:
        typeof row.view.title === 'string'
          ? row.view.title
          : (row.view.title?.['en-US'] ?? row.view.name),
    });
  const noteOf = (row: PluginRow): string =>
    t(`technical.plugins.v3.names.${row.slug}.note`, {
      defaultValue:
        typeof row.view.description === 'string'
          ? row.view.description
          : (row.view.description?.['en-US'] ?? ''),
    });

  const total = counts(rows);
  const visible = rows.filter(
    (row) =>
      inFilter(row, filter) &&
      matches(row, `${titleOf(row)} ${noteOf(row)}`, search),
  );
  const [left, right] = halves(visible);
  const selected = rows.find((row) => row.slug === params.get('plugin'));
  const open = (row: PluginRow | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (row) next.set('plugin', row.slug);
      else next.delete('plugin');
      return next;
    });

  const stateBadge = (row: PluginRow): ReactElement => (
    <StatusBadge status={CHIP[row.state]} dot={false} className='rounded-md'>
      {t(`technical.plugins.v3.state.${row.state}`)}
    </StatusBadge>
  );

  const columns: ColumnDef<PluginRow>[] = [
    {
      id: 'plugin',
      header: t('technical.plugins.v3.colPlugin'),
      accessorFn: (row) => titleOf(row),
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <CellStack
          wrap
          primary={<span className='font-medium'>{titleOf(row.original)}</span>}
          secondary={noteOf(row.original) || undefined}
        />
      ),
    },
    {
      id: 'state',
      header: t('technical.plugins.v3.colState'),
      accessorFn: (row) => row.state,
      meta: { fitWidth: 120 },
      cell: ({ row }) => stateBadge(row.original),
    },
    {
      id: 'where',
      header: t('technical.plugins.v3.colWhere'),
      enableSorting: false,
      meta: { wrap: true, autoHide: 2, fitWidth: 150 },
      cell: ({ row }) => {
        const item = row.original;
        if (!item.view.enabled)
          return (
            <span className='text-muted-foreground'>
              {t('technical.plugins.v3.where.enable')}
            </span>
          );
        const where = PLUGIN_WHERE[item.slug];
        if (where === 'background')
          return (
            <span className='text-muted-foreground'>
              {t('technical.plugins.v3.where.background')}
            </span>
          );
        if (where === 'personal')
          return <span>{t('technical.plugins.v3.where.personal')}</span>;
        const path = where ? pathOfRoute(where.route, tree, denied) : undefined;
        return path ? (
          <Link
            to={path}
            onClick={(event) => event.stopPropagation()}
            className='text-primary hover:underline max-lg:inline-flex max-lg:min-h-11 max-lg:min-w-11 max-lg:items-center pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center'
          >
            {t(`technical.plugins.v3.names.${item.slug}.where`)}
          </Link>
        ) : (
          <span className='text-muted-foreground'>
            {t('technical.plugins.v3.where.none')}
          </span>
        );
      },
    },
  ];

  const table = (data: PluginRow[], id: string): ReactElement => (
    <DataTable<PluginRow>
      key={id}
      tableId={null}
      columns={columns}
      data={data}
      getRowId={(row) => row.view.packageName}
      pagination={false}
      actionsColumnId={null}
      onRowClick={(row) => open(row.original)}
      renderCard={(row) => (
        <div
          role='button'
          tabIndex={0}
          onClick={() => open(row.original)}
          onKeyDown={(event) => event.key === 'Enter' && open(row.original)}
          className='flex min-h-8 pointer-coarse:min-h-11 items-start justify-between gap-3 rounded-lg border p-3 text-sm'
        >
          <CellStack
            wrap
            primary={
              <span className='font-medium'>{titleOf(row.original)}</span>
            }
            secondary={noteOf(row.original) || undefined}
          />
          {stateBadge(row.original)}
        </div>
      )}
    />
  );

  return (
    <div data-testid='plugins-screen' className='flex flex-col gap-4'>
      {query.isError ? (
        <SettingsError
          error={new Error(t('technical.plugins.v3.loadFailed'))}
          retry={() => void query.refetch()}
        />
      ) : null}
      {query.isPending ? <Loading /> : null}
      {query.data ? (
        <>
          <StatusLine
            level={total.attention > 0 ? 'warn' : 'ok'}
            actions={
              <div className='flex flex-wrap items-center gap-2'>
                <div className='w-full sm:w-64'>
                  <DataTableSearch
                    value={search}
                    onSearch={setSearch}
                    label={t('technical.plugins.v3.search')}
                    placeholder={t('technical.plugins.v3.search')}
                  />
                </div>
                <SegmentedButtons
                  value={filter}
                  ariaLabel={t('technical.plugins.v3.filterLabel')}
                  onChange={setFilter}
                  options={[
                    {
                      value: 'all',
                      label: t('technical.plugins.v3.filterAll'),
                    },
                    {
                      value: 'enabled',
                      label: t('technical.plugins.v3.filterOn'),
                    },
                    {
                      value: 'disabled',
                      label: t('technical.plugins.v3.filterOff'),
                    },
                  ]}
                />
              </div>
            }
          >
            {total.attention > 0
              ? t('technical.plugins.v3.summaryAttention', {
                  on: total.enabled,
                  count: total.attention,
                })
              : t('technical.plugins.v3.summary', {
                  on: total.enabled,
                  off: total.disabled,
                })}
          </StatusLine>
          {visible.length === 0 ? (
            <EmptyState
              icon={BlocksIcon}
              tone='slate'
              title={t('technical.plugins.v3.empty')}
            />
          ) : (
            <div className='grid items-start gap-4 min-[1100px]:grid-cols-2'>
              {table(left, 'left')}
              {right.length > 0 ? table(right, 'right') : null}
            </div>
          )}
          <p className='text-sm text-muted-foreground'>
            {t('technical.plugins.v3.hint')}
          </p>
        </>
      ) : null}
      <PluginSheet
        row={selected}
        rows={rows}
        deployed={Boolean(query.data?.meta.deployed)}
        titleOf={titleOf}
        onClose={() => open(null)}
      />
    </div>
  );
}

function PluginSheet({
  row,
  rows,
  deployed,
  titleOf,
  onClose,
}: {
  readonly row: PluginRow | undefined;
  readonly rows: readonly PluginRow[];
  readonly deployed: boolean;
  readonly titleOf: (row: PluginRow) => string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'copied' | 'failed' | undefined>();
  const none = t('technical.plugins.v3.sheet.none');
  const names = (items: readonly PluginRow[]): string =>
    items.map((item) => titleOf(item)).join(', ') || none;
  // A package the list does not hold shows by its package name.
  const packageTitle = (packageName: string): string => {
    const found = rows.find((item) => item.view.packageName === packageName);
    return found ? titleOf(found) : packageName;
  };
  const commands = row ? commandsOf(row, rows) : [];
  const dependents = row ? dependentsOf(row, rows) : undefined;
  const reasons = row ? reasonsOf(row) : [];
  return (
    <DetailSheet
      open={Boolean(row)}
      onClose={() => {
        setCopied(undefined);
        onClose();
      }}
      title={row ? titleOf(row) : ''}
      badge={
        row ? (
          <StatusBadge
            status={CHIP[row.state]}
            dot={false}
            className='rounded-md'
          >
            {t(`technical.plugins.v3.state.${row.state}`)}
          </StatusBadge>
        ) : null
      }
      actions={
        commands.length > 0 ? (
          <Button
            variant='outline'
            onClick={() =>
              void copyText(commands.map((item) => item.line).join('\n')).then(
                (done) => setCopied(done ? 'copied' : 'failed'),
              )
            }
          >
            <CopyIcon aria-hidden />
            {copied === 'copied'
              ? t('technical.plugins.v3.sheet.copied')
              : t('technical.plugins.v3.sheet.copy')}
          </Button>
        ) : null
      }
    >
      {row ? (
        <>
          <Facts
            items={[
              [t('technical.plugins.v3.sheet.package'), row.view.packageName],
              [
                t('technical.plugins.v3.sheet.version'),
                row.view.version ?? '-',
              ],
              [
                t('technical.plugins.v3.sheet.requires'),
                row.view.requires.length
                  ? row.view.requires.map(packageTitle).join(', ')
                  : none,
              ],
              ...(row.view.enabled && dependents
                ? ([
                    [
                      t('technical.plugins.v3.sheet.depRequired'),
                      names(dependents.required),
                    ],
                    [
                      t('technical.plugins.v3.sheet.depOptional'),
                      names(dependents.optional),
                    ],
                  ] as const)
                : []),
            ]}
          />
          {reasons.length > 0 ? (
            <ul className='flex flex-col gap-1.5 text-(--status-warning)'>
              {reasons.map((reason) => (
                <li key={reason}>
                  {t(`technical.plugins.v3.reasons.${reason}`, {
                    names: row.view.missingRequires
                      .map(packageTitle)
                      .join(', '),
                  })}
                </li>
              ))}
            </ul>
          ) : null}
          {commands.length > 0 ? (
            <Section title={t('technical.plugins.v3.sheet.commands')}>
              <div className='flex flex-col gap-2 rounded-lg bg-muted px-3 py-2 font-mono text-xs'>
                {commands.map((item) => (
                  <div key={item.line}>
                    <code className='block break-words whitespace-pre-wrap select-all'>
                      {item.line}
                    </code>
                    <div className='font-sans text-muted-foreground'>
                      {t(`technical.plugins.v3.sheet.${item.kind}`)}
                    </div>
                  </div>
                ))}
              </div>
              <p className='text-muted-foreground'>
                {deployed
                  ? t('technical.plugins.v3.sheet.deployed')
                  : t('technical.plugins.v3.sheet.restart')}
              </p>
              {copied === 'failed' ? (
                <p role='alert' className='text-destructive'>
                  {t('technical.plugins.v3.sheet.copyFailed')}
                </p>
              ) : null}
            </Section>
          ) : null}
        </>
      ) : null}
    </DetailSheet>
  );
}
