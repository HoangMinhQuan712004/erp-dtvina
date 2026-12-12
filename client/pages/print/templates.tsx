import { resolveListState } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  FileSpreadsheetIcon,
  FileTextIcon,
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
import { PageContainer } from '#components/page-container';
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

import { useAdminTemplates, useTargets } from './admin.js';

type View = 'all' | 'custom' | 'builtin';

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
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>('all');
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

  // A column nothing fills is not drawn: it comes back as soon as a type uses a template of its own or has several.
  const showCurrent = groups.some((row) => !row.current.builtin);
  const showCount = groups.some((row) => row.count > 1);
  const columns = useMemo<ColumnDef<Group>[]>(
    () =>
      (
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
              <span className='block font-medium whitespace-normal wrap-anywhere'>
                {row.original.title}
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
              row.original.current.builtin ? null : (
                <span className='flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal'>
                  <span className='min-w-0 wrap-anywhere'>
                    {currentText(row.original)}
                  </span>
                  <Badge variant='outline' className='rounded-md font-normal'>
                    {t('printRedo.own')}
                  </Badge>
                </span>
              ),
          },
          {
            id: 'count',
            accessorFn: (row) => row.count,
            header: t('printRedo.columns.count'),
            meta: {
              label: t('printRedo.columns.count'),
              fitWidth: 110,
              align: 'end',
            },
            cell: ({ row }) =>
              row.original.count > 1 ? row.original.count : null,
          },
          {
            id: 'format',
            accessorFn: (row) => row.current.format,
            header: t('printRedo.columns.file'),
            meta: { label: t('printRedo.columns.file'), fitWidth: 100 },
            cell: ({ row }) => {
              const excel = row.original.current.format === 'xlsx';
              const Icon = excel ? FileSpreadsheetIcon : FileTextIcon;
              return (
                <span className='inline-flex items-center gap-1.5'>
                  <Icon
                    className={
                      excel
                        ? 'size-4 text-(--status-success)'
                        : 'size-4 text-primary'
                    }
                    aria-hidden
                  />
                  {t(
                    excel
                      ? 'print.admin.formatExcel'
                      : 'print.admin.formatWord',
                  )}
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
        ] as ColumnDef<Group>[]
      ).filter(
        (column) =>
          (column.id !== 'current' || showCurrent) &&
          (column.id !== 'count' || showCount),
      ),
    [t, i18n.language, showCurrent, showCount],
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
            <Button
              nativeButton={false}
              render={<Link to='upload' />}
              className='ml-auto'
              aria-label={t('print.admin.upload.open')}
            >
              <UploadIcon aria-hidden />
              <span className='max-sm:sr-only'>
                {t('print.admin.upload.open')}
              </span>
            </Button>
          </>
        )}
        renderCard={(row) => (
          <div
            role='button'
            tabIndex={0}
            className='flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm'
            onClick={() => open(row.original.current.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') open(row.original.current.id);
            }}
          >
            <span className='font-medium'>{row.original.title}</span>
            {row.original.current.builtin ? null : (
              <span className='flex flex-wrap items-center gap-2 text-muted-foreground'>
                {currentText(row.original)}
                <Badge variant='outline' className='rounded-md font-normal'>
                  {t('printRedo.own')}
                </Badge>
              </span>
            )}
          </div>
        )}
        pagination={false}
        groups={{
          by: (row) => row.current.targetKind,
          head: (key) => [
            {
              key: `group-${key}`,
              tone: 'group',
              label: t(`printRedo.groups.${key}`),
              card: (
                <span className='px-1 pt-2 text-sm font-semibold'>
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
