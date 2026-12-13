import { resolveListState } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChartColumnIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  LayoutGridIcon,
  ListIcon,
  PrinterIcon,
  UploadIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';

import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Skeleton } from '#components/ui/skeleton';
import type { PrintTemplate } from '#components/print/model';
import { Badge } from '#components/ui/badge';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { matchesSearch } from '#lib/search-text';

import { useAdminTemplates, usePrintStats, useTargets } from './admin.js';
import { TemplatesGallery, type GalleryItem } from './templates-gallery.js';
import { SettingsError } from '../settings/shared.js';

type View = 'all' | 'custom' | 'builtin';
type Layout = 'grid' | 'list';
const LAYOUT_KEY = 'erp2.print.templates.layout';
/** The person's own choice, or null when they never made one. */
const savedLayout = (): Layout | null => {
  try {
    const value = localStorage.getItem(LAYOUT_KEY);
    return value === 'list' || value === 'grid' ? value : null;
  } catch {
    return null;
  }
};
/** More than this many types and the dense table is the default: a grid that long is scrolled, not scanned. */
const LIST_BY_DEFAULT_OVER = 20;

/** A shipped template's name without the "(mẫu in chuẩn)" the whole column would repeat. */
const plainName = (template: PrintTemplate): string =>
  template.builtin
    ? template.name.replace(
        /\s*\((mẫu in chuẩn|standard print format)\)$/iu,
        '',
      )
    : template.name;

/** What one row stands for: a document type or a report, the template it prints with and the others it could. */
interface Group {
  readonly id: string;
  readonly title: string;
  readonly current: PrintTemplate;
  readonly count: number;
  readonly hasOwn: boolean;
  readonly updatedAt: string;
}

/**
 * System settings → In ấn → Mẫu in: one row per thing that prints (a document type or a report), with the template it
 * prints with now (docs/design/lam-lai-5-module.md, "In ấn"). The default template is "Mẫu chuẩn" when the application
 * shipped it, else its name; the count shows only when the type has more than one. A row opens that template's drawer,
 * where the type's other templates are listed. The filter is a box in the toolbar, not a second strip of tabs.
 */
export default function PrintTemplatesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const templates = useAdminTemplates();
  const targets = useTargets();
  const stats = usePrintStats();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('all');
  const [chosen, setChosen] = useState<Layout | null>(savedLayout);
  const groups = useMemo<Group[]>(() => {
    const titles = new Map(
      (targets ?? []).map((item) => [`${item.kind}:${item.key}`, item.title]),
    );
    const byType = new Map<string, PrintTemplate[]>();
    for (const row of templates.data ?? []) {
      const id = `${row.targetKind}:${row.targetKey}`;
      byType.set(id, [...(byType.get(id) ?? []), row]);
    }
    return (
      [...byType.entries()]
        .map(([id, rows]) => {
          const current =
            rows.find((row) => row.isDefault && row.active) ??
            rows.find((row) => row.active) ??
            rows[0];
          return {
            id,
            title: titles.get(id) ?? current.targetKey,
            current,
            count: rows.length,
            hasOwn: rows.some((row) => !row.builtin),
            updatedAt: rows.reduce(
              (latest, row) =>
                row.updatedAt > latest ? row.updatedAt : latest,
              rows[0].updatedAt,
            ),
          };
        })
        // Documents first, then reports, each by name.
        .sort(
          (a, b) =>
            Number(a.current.targetKind === 'report') -
              Number(b.current.targetKind === 'report') ||
            a.title.localeCompare(b.title, i18n.language),
        )
    );
  }, [templates.data, targets, i18n.language]);
  const layout: Layout =
    chosen ?? (groups.length > LIST_BY_DEFAULT_OVER ? 'list' : 'grid');
  const counts = useMemo(
    () => ({
      all: groups.length,
      builtin: groups.filter((row) => !row.hasOwn).length,
      custom: groups.filter((row) => row.hasOwn).length,
    }),
    [groups],
  );
  const shown = useMemo(
    () =>
      groups.filter(
        (row) =>
          (view === 'all' || (view === 'builtin') === !row.hasOwn) &&
          (!query || matchesSearch(`${row.title} ${row.current.name}`, query)),
      ),
    [groups, view, query],
  );
  // A shipped template says nothing (it is the same on every row); only a template of the company's own shows its name.
  const currentText = (row: Group): string =>
    row.current.builtin ? '' : plainName(row.current);

  const columns = useMemo<ColumnDef<Group>[]>(
    () =>
      [
        {
          id: 'title',
          accessorFn: (row) => row.title,
          header: ({ column }) => (
            <DataTableColumnHeader
              column={column}
              title={t('printRedo.columns.type')}
            />
          ),
          meta: {
            label: t('printRedo.columns.type'),
            wrap: true,
            minWidth: 220,
          },
          enableHiding: false,
          cell: ({ row }) => (
            <span className='flex flex-wrap items-center gap-x-2 whitespace-normal'>
              <span className='font-medium wrap-anywhere'>
                {row.original.title}
              </span>
              {row.original.count > 1 ? (
                <span className='text-xs text-muted-foreground'>
                  {t('printRedo.templateCount', {
                    count: row.original.count,
                  })}
                </span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'current',
          accessorFn: (row) => currentText(row),
          header: t('printRedo.columns.current'),
          meta: {
            label: t('printRedo.columns.current'),
            wrap: true,
            minWidth: 160,
            fitWidth: 220,
          },
          cell: ({ row }) =>
            row.original.current.builtin ? (
              <span className='text-muted-foreground'>
                {t('printRedo.standard')}
              </span>
            ) : (
              <span className='flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal'>
                <Badge variant='outline' className='rounded-md font-normal'>
                  {t('printRedo.own')}
                </Badge>
                <span className='text-muted-foreground min-w-0 wrap-anywhere'>
                  {currentText(row.original)}
                </span>
              </span>
            ),
        },
        {
          id: 'format',
          accessorFn: (row) => row.current.format,
          header: t('printRedo.columns.file'),
          meta: { label: t('printRedo.columns.file'), fitWidth: 100 },
          cell: ({ row }) => {
            const excel = row.original.current.format === 'xlsx';
            return (
              <span className='flex items-center gap-2'>
                <IconTile
                  icon={excel ? FileSpreadsheetIcon : FileTextIcon}
                  tone={excel ? 'green' : 'blue'}
                  size={24}
                />
                {t(
                  excel ? 'print.admin.formatExcel' : 'print.admin.formatWord',
                )}
              </span>
            );
          },
        },
        {
          id: 'runs',
          accessorFn: (row) => stats?.targets[row.id]?.runs ?? 0,
          header: ({ column }) => (
            <DataTableColumnHeader
              column={column}
              title={t('printRedo.columns.runs')}
            />
          ),
          meta: {
            label: t('printRedo.columns.runs'),
            fitWidth: 130,
            minWidth: 120,
            wrap: true,
            align: 'end',
          },
          cell: ({ row }) => {
            const runs = stats
              ? (stats.targets[row.original.id]?.runs ?? 0)
              : undefined;
            return runs === undefined ? null : (
              <span
                data-testid='print-runs'
                className={runs === 0 ? 'text-muted-foreground' : undefined}
              >
                {runs.toLocaleString(i18n.language)}
              </span>
            );
          },
        },
        {
          id: 'updatedAt',
          accessorFn: (row) => row.updatedAt,
          header: ({ column }) => (
            <DataTableColumnHeader
              column={column}
              title={t('print.admin.columns.updatedAt')}
            />
          ),
          meta: { label: t('print.admin.columns.updatedAt'), fitWidth: 120 },
          cell: ({ row }) =>
            new Intl.DateTimeFormat(i18n.language, {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            }).format(new Date(row.original.updatedAt)),
        },
      ] as ColumnDef<Group>[],
    [t, i18n.language, stats],
  );

  const open = (id: string) => void navigate(encodeURIComponent(id));
  // No number in the box until there is something to count.
  const loaded = templates.data !== undefined && targets !== undefined;
  const viewItems = (['all', 'custom', 'builtin'] as const).map((value) => ({
    value,
    label: loaded
      ? t(`printRedo.views.${value}`, { count: counts[value] })
      : t(`printRedo.viewNames.${value}`),
  }));
  const listState = resolveListState(
    {
      data: templates.data,
      error: templates.error,
      isPending: templates.isPending || targets === undefined,
    },
    shown.length,
    Boolean(query) || view !== 'all',
  );

  const upload = (
    <Button
      nativeButton={false}
      render={<Link to='upload' />}
      className='ml-auto'
      aria-label={t('print.admin.upload.open')}
    >
      <UploadIcon aria-hidden />
      <span className='max-sm:sr-only'>{t('print.admin.upload.open')}</span>
    </Button>
  );
  const viewSelect = (
    <Select
      items={viewItems}
      value={view}
      onValueChange={(value) => setView(String(value) as View)}
    >
      <SelectTrigger
        aria-label={t('chungTu.print.viewLabel')}
        className='w-32 sm:w-44'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {viewItems.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  const layoutSwitch = (
    <SegmentedButtons
      value={layout}
      ariaLabel={t('printRedo.layout.label')}
      onChange={(value) => {
        setChosen(value);
        try {
          localStorage.setItem(LAYOUT_KEY, value);
        } catch {
          /* a browser that keeps nothing keeps the choice only until the page closes */
        }
      }}
      options={[
        {
          value: 'grid',
          label: (
            <span className='flex items-center gap-1.5'>
              <LayoutGridIcon className='size-4' aria-hidden />
              <span className='max-sm:sr-only'>
                {t('printRedo.layout.grid')}
              </span>
            </span>
          ),
        },
        {
          value: 'list',
          label: (
            <span className='flex items-center gap-1.5'>
              <ListIcon className='size-4' aria-hidden />
              <span className='max-sm:sr-only'>
                {t('printRedo.layout.list')}
              </span>
            </span>
          ),
        },
      ]}
    />
  );
  const items = useMemo<GalleryItem[]>(
    () =>
      shown.map((row) => ({
        id: row.id,
        templateId: row.current.id,
        revisionId: row.current.revisionId,
        kind: row.current.targetKind,
        title: row.title,
        count: row.count,
        format: row.current.format,
        ownName: currentText(row),
        runs: stats ? (stats.targets[row.id]?.runs ?? 0) : undefined,
      })),
    [shown, stats],
  );

  if (layout === 'grid')
    return (
      <PageContainer>
        <div className='flex flex-col gap-4'>
          <div className='flex flex-wrap items-center gap-2'>
            <div className='min-w-0 flex-1 basis-56 sm:max-w-sm'>
              <DataTableSearch
                value={query}
                onSearch={setQuery}
                label={t('chungTu.print.search')}
                placeholder={t('printRedo.search')}
              />
            </div>
            {viewSelect}
            {layoutSwitch}
            {upload}
          </div>
          {listState === 'loading' ? (
            <div className='grid grid-cols-[repeat(auto-fill,minmax(min(11rem,45%),1fr))] gap-3'>
              {Array.from({ length: 12 }, (_, index) => (
                <Skeleton key={index} className='aspect-[4/5] w-full' />
              ))}
            </div>
          ) : listState === 'failed' ||
            listState === 'forbidden' ||
            listState === 'unauthenticated' ||
            templates.error ? (
            <SettingsError
              error={templates.error}
              retry={() => void templates.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={PrinterIcon}
              tone='rose'
              title={t(
                query || view !== 'all'
                  ? 'printRedo.noResults'
                  : 'print.admin.empty.title',
              )}
            />
          ) : (
            <TemplatesGallery items={items} onOpen={open} />
          )}
        </div>
        <Outlet />
      </PageContainer>
    );

  return (
    <PageContainer>
      <DataTable
        tableId='print.templates'
        columns={columns}
        data={shown}
        search={
          <DataTableSearch
            value={query}
            onSearch={setQuery}
            label={t('chungTu.print.search')}
            placeholder={t('printRedo.search')}
          />
        }
        toolbar={() => (
          <>
            {viewSelect}
            {layoutSwitch}
            {upload}
          </>
        )}
        renderCard={(row) => {
          const runs = stats
            ? (stats.targets[row.original.id]?.runs ?? 0)
            : undefined;
          return (
            <div
              role='button'
              tabIndex={0}
              data-testid='print-row'
              className='bg-card grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg border px-3 py-2 text-[13px]'
              onClick={() => open(row.original.current.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') open(row.original.current.id);
              }}
            >
              <span className='font-medium wrap-anywhere'>
                {row.original.title}
              </span>
              <span className='text-muted-foreground text-right tabular-nums'>
                {runs === undefined
                  ? ''
                  : t('printRedo.runsShort', { count: runs })}
              </span>
              <span className='text-muted-foreground col-span-2 flex min-w-0 items-center gap-2'>
                <span className='min-w-0 wrap-anywhere'>
                  {row.original.current.builtin
                    ? t('printRedo.standard')
                    : currentText(row.original)}
                </span>
                {row.original.current.builtin ? null : (
                  <Badge variant='outline' className='rounded-md font-normal'>
                    {t('printRedo.own')}
                  </Badge>
                )}
              </span>
            </div>
          );
        }}
        pagination={false}
        groups={{
          by: (row) => row.current.targetKind,
          head: (key) => [
            {
              key: `group-${key}`,
              tone: 'group',
              label: (
                <span className='flex items-center gap-2'>
                  <IconTile
                    icon={key === 'report' ? ChartColumnIcon : FileTextIcon}
                    tone={key === 'report' ? 'violet' : 'blue'}
                    size={24}
                  />
                  {t(`printRedo.groups.${key}`)}
                </span>
              ),
              card: (
                <span className='flex items-center gap-2 px-1 pt-2 text-sm font-semibold'>
                  <IconTile
                    icon={key === 'report' ? ChartColumnIcon : FileTextIcon}
                    tone={key === 'report' ? 'violet' : 'blue'}
                    size={24}
                  />
                  {t(`printRedo.groups.${key}`)}
                </span>
              ),
            },
          ],
        }}
        loading={templates.isPending || targets === undefined}
        listState={listState}
        onRetry={() => void templates.refetch()}
        getRowId={(row) => row.id}
        onRowClick={(row) => open(row.original.current.id)}
        emptyState={
          <EmptyState
            icon={PrinterIcon}
            tone='rose'
            title={t('print.admin.empty.title')}
          />
        }
      />
      <Outlet />
    </PageContainer>
  );
}
