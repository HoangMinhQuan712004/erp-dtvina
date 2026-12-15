/* eslint-disable react-refresh/only-export-components -- the query hook is read by the page for the tab's count */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { History } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';

import { useAuditLabels } from '../audit/labels.js';
import { SettingsError } from '../shared.js';
import { changeKind, type CompanyLogRow } from './company-log-model.js';
import { companyLabel, keyExists } from './row-text.js';

interface LogPage {
  readonly data: readonly CompanyLogRow[];
  readonly meta: { readonly nextCursor: string | null };
}

/** What each field of one save became: "Sửa Điện thoại: a → b", "Điền Địa chỉ: …", "Thay Biểu trưng". */
function ChangeLines({ row }: { readonly row: CompanyLogRow }): ReactElement {
  const { t } = useTranslation();
  const exists = keyExists(t);
  return (
    <>
      {Object.entries(row.fields).map(([name, change]) => {
        const { kind, before, after } = changeKind(change);
        const plain = before === undefined && after === undefined;
        return (
          <span key={name} className='block'>
            {t(`companyPage.log.${kind}`)}{' '}
            <b>{companyLabel(t, exists, name)}</b>
            {plain
              ? null
              : kind === 'edit'
                ? `: ${before} → ${after}`
                : `: ${kind === 'fill' ? after : before}`}
          </span>
        );
      })}
    </>
  );
}

export function useCompanyLog(enabled = true) {
  const api = useApiClient();
  return useInfiniteQuery({
    enabled,
    queryKey: ['company-log'],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      await api.request<LogPage>({
        path: 'erp/settingsFigures/companyLog',
        query: pageParam ? { cursor: pageParam } : {},
        signal,
      }),
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
  });
}

/** The saves loaded so far, newest first; the page reads it for the count beside the tab's name. */
export function companyLogRows(
  log: ReturnType<typeof useCompanyLog>,
): CompanyLogRow[] {
  return log.data?.pages.flatMap((page) => page.data) ?? [];
}

/**
 * Company › Nhật ký (components.md, "A record's change log is its own Nhật ký tab"): each save of the company
 * information, newest first, with who saved it and what each field was before and after. Fifty at a time by the
 * server's cursor. The audit permission is not needed: the server answers to the one who may read the company.
 */
export function CompanyLog({
  log,
}: {
  readonly log: ReturnType<typeof useCompanyLog>;
}): ReactElement {
  const { t } = useTranslation();
  const labels = useAuditLabels();
  const rows = useMemo(() => companyLogRows(log), [log]);
  const columns = useMemo<ColumnDef<CompanyLogRow>[]>(
    () => [
      {
        id: 'time',
        accessorFn: (row) => row.occurredAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('companyPage.log.time')}
          />
        ),
        meta: {
          label: t('companyPage.log.time'),
          plain: true,
          fitWidth: 150,
          minWidth: 150,
        },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-nowrap tabular-nums'>
            {labels.time(row.original.occurredAt)}
          </span>
        ),
      },
      {
        id: 'actor',
        accessorFn: (row) => row.actorName ?? '',
        header: t('companyPage.log.actor'),
        meta: {
          label: t('companyPage.log.actor'),
          wrap: true,
          minWidth: 140,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal wrap-anywhere'>
            {row.original.actorName ?? t('companyPage.log.system')}
          </span>
        ),
      },
      {
        id: 'change',
        accessorFn: (row) => Object.keys(row.fields).join(' '),
        header: t('companyPage.log.change'),
        meta: {
          label: t('companyPage.log.change'),
          wrap: true,
          minWidth: 260,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='whitespace-normal wrap-anywhere'>
            <ChangeLines row={row.original} />
          </span>
        ),
      },
    ],
    [t, labels],
  );
  return (
    <div className='flex flex-col gap-3'>
      <SettingsError
        error={log.error ?? undefined}
        retry={() => void log.refetch()}
      />
      <DataTable<CompanyLogRow>
        tableId='company.log'
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        pagination={false}
        loading={log.isPending}
        data-testid='company-log-table'
        emptyState={
          <EmptyState
            icon={History}
            tone='slate'
            title={t('companyPage.log.empty')}
            description={t('companyPage.log.emptyHint')}
          />
        }
        renderCard={(row) => (
          <div className='flex min-h-8 pointer-coarse:min-h-11 flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-[13px]'>
            <span className='flex items-center justify-between gap-2 text-muted-foreground'>
              <span className='wrap-anywhere'>
                {row.original.actorName ?? t('companyPage.log.system')}
              </span>
              <span className='tabular-nums'>
                {labels.time(row.original.occurredAt)}
              </span>
            </span>
            <span className='wrap-anywhere'>
              <ChangeLines row={row.original} />
            </span>
          </div>
        )}
      />
      {log.hasNextPage ? (
        <Button
          type='button'
          variant='outline'
          className='w-fit pointer-coarse:min-h-11'
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
        >
          {t('companyPage.log.more')}
        </Button>
      ) : null}
    </div>
  );
}
