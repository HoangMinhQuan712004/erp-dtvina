import { resolveListState } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import type {
  DocumentRecord,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { RecordLink } from '#components/record-link';
import { SearchHighlight } from '#components/search-highlight';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { useKeptCount, useShownCount } from '#hooks/use-kept-count';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { useOriginState } from '#lib/return-origin';
import { useTableUrlState } from '#hooks/use-table-url-state';

const PAGE_SIZES = [20, 50, 100] as const;

interface RecordsPage {
  readonly items: readonly DocumentRecord[];
  readonly hasMore: boolean;
  /** Only on a page that counted (perf-database.md 1a); the tab keeps it while it turns pages. */
  readonly total?: number;
  readonly totalCapped?: boolean;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isDocumentStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

/** Day, month and year in the viewer's language. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the search page's two views
export function useDateFormat(): Intl.DateTimeFormat {
  const { i18n } = useTranslation();
  const language = i18n.language;
  return useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [language],
  );
}

/**
 * One type's tab on the search page: that type's own list read with `q` (`GET /api/documents/:type/records`), paged
 * and sortable on the URL, with the number, name, status and date. The name is the type's first searchable field of its
 * own, as `GET /api/search` labels a result. "Mở trong danh sách" opens the type's list with `q` filled in, to filter
 * and export further, once the type has a list route (`#lib/document-links`).
 */
export function SearchTypeResults({
  type,
  q,
  listPath,
  recordPath,
}: {
  readonly type: string;
  readonly q: string;
  readonly listPath: string | undefined;
  readonly recordPath: (id: string) => string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const origin = useOriginState(t('search.page.title'));
  const date = useDateFormat();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${encodeURIComponent(type)}`,
  );
  const description = described.data?.data;
  const catalog = description?.kind === 'catalog';
  const numberField = catalog ? 'code' : 'number';
  // A person who sees a type's records only through approval or sharing may not describe it; the name column then stays
  // empty rather than the tab failing.
  const labelField = description?.fields.find(
    (field) => field.searchable && !field.common,
  )?.name;
  const sortColumns = useMemo(
    () => [
      numberField,
      ...(labelField ? [labelField] : []),
      ...(catalog ? [] : ['status']),
      'createdAt',
    ],
    [numberField, labelField, catalog],
  );
  const table = useTableUrlState({
    defaultPageSize: 20,
    pageSizeOptions: PAGE_SIZES,
    sortColumns,
    // Unsorted until the person picks a column, so the server's ranking of the search stays in charge.
    defaultSorting: [],
  });
  const { pageIndex, pageSize } = table.paginationState;
  const listBase = `documents/${encodeURIComponent(type)}/records`;
  const listQuery = {
    q,
    // A search finds a cancelled document too: someone looking for a number must not be told it does not exist.
    includeCancelled: 'true',
    sort: table.sortingState
      .map((sort) => `${sort.desc ? '-' : ''}${sort.id}`)
      .join(','),
  };
  const offset = pageIndex * pageSize;
  // As the document list (perf-database.md 1a): the server counts on the first page, a later page asks only when no
  // total is kept for this search and sort or the kept one proved out of date, and "next" follows `hasMore`. Asking
  // `count=true` on every page would count again at each turn, which is what 1a removed.
  const count = useKeptCount(
    buildListPath(listBase, listQuery),
    String(offset),
  );
  const path = buildListPath(listBase, {
    ...listQuery,
    limit: pageSize,
    offset,
    count: offset > 0 && count.ask ? 'true' : undefined,
  });
  const records = useListData<{ data: RecordsPage }>(path, {
    keepPreviousData: true,
  });
  const current = records.path === path;
  const page = records.data?.data;
  const rows = page?.items ?? [];
  const shownCount = useShownCount(
    count,
    current && page && !records.error
      ? {
          before: offset,
          rows: page.items.length,
          hasMore: page.hasMore,
          counted:
            page.total !== undefined
              ? { total: page.total, capped: page.totalCapped === true }
              : undefined,
        }
      : undefined,
  );

  const columns = useMemo<ColumnDef<DocumentRecord>[]>(() => {
    const cells: {
      id: string;
      header: string;
      cell: (record: DocumentRecord) => ReactNode;
      plain?: boolean;
    }[] = [
      {
        id: numberField,
        header: t(
          catalog ? 'search.page.columns.code' : 'search.page.columns.number',
        ),
        // The number holds the bold of a match, so it is not drawn bold as the record's name.
        plain: true,
        cell: (record) => {
          const value = text(record[numberField]);
          const href = recordPath(record.id);
          const shown = <SearchHighlight text={value} query={q} />;
          return href ? (
            <RecordLink
              to={href}
              state={origin}
              className='font-normal tabular-nums'
            >
              {shown}
            </RecordLink>
          ) : (
            <span className='tabular-nums'>{shown}</span>
          );
        },
      },
      ...(labelField
        ? [
            {
              id: labelField,
              header: t('search.page.columns.name'),
              cell: (record: DocumentRecord) => (
                <span className='block max-w-96 truncate'>
                  <SearchHighlight text={text(record[labelField])} query={q} />
                </span>
              ),
            },
          ]
        : []),
      ...(catalog
        ? []
        : [
            {
              id: 'status',
              header: t('search.page.columns.status'),
              cell: (record: DocumentRecord) =>
                isDocumentStatus(record.status) ? (
                  <StatusBadge status={record.status}>
                    {t(`docs.statuses.${record.status}`)}
                  </StatusBadge>
                ) : null,
            },
          ]),
      {
        id: 'createdAt',
        header: t('search.page.columns.createdAt'),
        cell: (record) =>
          typeof record.createdAt === 'string' ? (
            <span className='tabular-nums'>
              {date.format(new Date(record.createdAt))}
            </span>
          ) : null,
      },
    ];
    return cells.map((column, index) => ({
      id: column.id,
      accessorFn: (record) => record[column.id],
      header: column.header,
      enableHiding: index !== 0,
      meta: { label: column.header, plain: column.plain },
      cell: ({ row }) => column.cell(row.original),
    }));
  }, [numberField, labelField, catalog, q, recordPath, t, date, origin]);

  const listState = resolveListState(
    {
      data: current ? records.data : undefined,
      error: table.error ?? records.error,
      isPending: records.loading && !current,
    },
    current ? rows.length : 0,
    true,
  );

  return (
    <div className='space-y-4'>
      {listPath ? (
        <div className='flex justify-end'>
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to={listPath} />}
          >
            {t('search.page.openInList')}
          </Button>
        </div>
      ) : null}
      <DataTable<DocumentRecord>
        tableId={`search.${type}`}
        columns={columns}
        data={current || rows.length ? rows : []}
        getRowId={(record) => record.id}
        manualPagination
        manualSorting
        rowCount={current ? (shownCount?.total ?? 0) : undefined}
        pageBounds={
          current && page
            ? {
                hasPrevious: pageIndex > 0,
                hasNext: page.hasMore,
                countCapped: shownCount?.capped ?? true,
              }
            : undefined
        }
        paginationState={table.paginationState}
        onPaginationChange={table.onPaginationChange}
        sortingState={table.sortingState}
        onSortingChange={table.onSortingChange}
        sortableColumns={table.sortableColumns}
        pageSizeOptions={table.pageSizeOptions}
        loading={records.loading}
        loadingIdentity={path}
        listState={listState}
        onRetry={records.reload}
        filtered
        noResults={t('search.page.noResults', { q })}
        getColumnLabel={(column) =>
          columns.find((item) => item.id === column.id)?.header as string
        }
        renderCard={(row) => {
          const record = row.original;
          const href = recordPath(record.id);
          const number = (
            <SearchHighlight text={text(record[numberField])} query={q} />
          );
          return (
            <div className='flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-sm'>
              <span className='flex items-start justify-between gap-2'>
                <span className='tabular-nums'>
                  {href ? (
                    <RecordLink
                      to={href}
                      state={origin}
                      className='font-normal'
                    >
                      {number}
                    </RecordLink>
                  ) : (
                    number
                  )}
                </span>
                {isDocumentStatus(record.status) ? (
                  <StatusBadge status={record.status} size='sm'>
                    {t(`docs.statuses.${record.status}`)}
                  </StatusBadge>
                ) : null}
              </span>
              {labelField && text(record[labelField]) ? (
                <span className='truncate'>
                  <SearchHighlight text={text(record[labelField])} query={q} />
                </span>
              ) : null}
              {typeof record.createdAt === 'string' ? (
                <span className='text-xs text-muted-foreground tabular-nums'>
                  {date.format(new Date(record.createdAt))}
                </span>
              ) : null}
            </div>
          );
        }}
      />
    </div>
  );
}
