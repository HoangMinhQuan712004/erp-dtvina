import type { ColumnDef } from '@tanstack/react-table';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';

import { DataTable, type DataTableTree } from '#components/data-table';
import { useMediaQuery, PHONE_QUERY } from '#components/list-detail/layout';
import { cn } from 'cn';

/** One account of the preview, as `POST /api/accounting/charts/preview` returns it. */
export interface PreviewAccount {
  readonly key: string;
  readonly parentKey: string | null;
  readonly line: number | null;
  readonly number: string | null;
  readonly name: string;
  readonly isGroup: boolean;
  readonly accountType: string | null;
  readonly rootType: string | null;
  readonly problem: boolean;
}

interface Row {
  readonly id: string;
  readonly account: PreviewAccount;
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly open: boolean;
  readonly tinted: boolean;
}

/** The tree of the chart a load would create, read only: the same `DataTable` tree mode as the chart of accounts. */
export function ChartPreviewTree({
  accounts,
  target,
  rootLabel,
  typeLabel,
}: {
  readonly accounts: readonly PreviewAccount[];
  /** A line to bring into view (a problem the person clicked); a new `nonce` scrolls again to the same one. */
  readonly target?: { readonly line: number; readonly nonce: number };
  readonly rootLabel: (value: string) => string;
  readonly typeLabel: (value: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const byKey = useMemo(
    () => new Map(accounts.map((account) => [account.key, account])),
    [accounts],
  );
  const children = useMemo(() => {
    const map = new Map<string | null, PreviewAccount[]>();
    for (const account of accounts) {
      const list = map.get(account.parentKey) ?? [];
      list.push(account);
      map.set(account.parentKey, list);
    }
    return map;
  }, [accounts]);
  const roots = useMemo(() => children.get(null) ?? [], [children]);
  // The roots start open; a new preview is a new tree (the page gives it a new `key`).
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(roots.map((root) => root.key)),
  );
  const hasLines = accounts.some((account) => account.line !== null);

  // The problem the person chose: its ancestors show it, its row is brought into view and tinted. Opening or closing
  // anything afterwards takes over (`dismissed`), so "Gập hết" still closes everything.
  const [dismissed, setDismissed] = useState<number>();
  const shown =
    target && target.nonce !== dismissed
      ? accounts.find((account) => account.line === target.line)
      : undefined;
  const forced = useMemo(() => {
    const keys = new Set<string>();
    for (
      let at = shown?.parentKey ? byKey.get(shown.parentKey) : undefined;
      at;
      at = at.parentKey ? byKey.get(at.parentKey) : undefined
    )
      keys.add(at.key);
    return keys;
  }, [shown, byKey]);
  const scroll = useMemo(
    () =>
      shown && target ? { id: shown.key, nonce: target.nonce } : undefined,
    [shown, target],
  );

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (list: readonly PreviewAccount[], depth: number): void => {
      for (const account of list) {
        const kids = children.get(account.key) ?? [];
        const isOpen = open.has(account.key) || forced.has(account.key);
        out.push({
          id: account.key,
          account,
          depth,
          hasChildren: kids.length > 0,
          open: isOpen,
          tinted: shown?.key === account.key,
        });
        if (isOpen) walk(kids, depth + 1);
      }
    };
    walk(roots, 0);
    return out;
  }, [children, roots, open, forced, shown]);

  const settle = useCallback(
    (change: (keys: Set<string>) => void) => {
      setOpen((before) => {
        const next = new Set([...before, ...forced]);
        change(next);
        return next;
      });
      setDismissed(target?.nonce);
    },
    [forced, target],
  );
  const toggle = useCallback(
    (key: string) =>
      settle((keys) => {
        if (!keys.delete(key)) keys.add(key);
      }),
    [settle],
  );
  const openAll = useCallback(
    () =>
      settle((keys) => {
        for (const account of accounts)
          if (children.has(account.key)) keys.add(account.key);
      }),
    [settle, accounts, children],
  );
  const closeAll = useCallback(
    () =>
      settle((keys) => {
        keys.clear();
        if (roots.length === 1) keys.add(roots[0].key);
      }),
    [settle, roots],
  );

  const label = (account: PreviewAccount): string =>
    account.number ? `${account.number} ${account.name}` : account.name;

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      ...(hasLines
        ? [
            {
              id: 'line',
              header: t('accounting.chart.preview.line'),
              enableSorting: false,
              enableHiding: false,
              meta: {
                label: t('accounting.chart.preview.line'),
                plain: true,
                fitWidth: 72,
                minWidth: 64,
              },
              cell: ({ row }) => (
                <span
                  className={cn(
                    'tabular-nums',
                    row.original.account.problem
                      ? 'font-medium text-destructive'
                      : 'text-muted-foreground',
                  )}
                >
                  {row.original.account.line}
                </span>
              ),
            } satisfies ColumnDef<Row>,
          ]
        : []),
      {
        id: 'number',
        header: t('accounting.chart.preview.number'),
        enableSorting: false,
        enableHiding: false,
        meta: {
          label: t('accounting.chart.preview.number'),
          plain: true,
          fitWidth: 88,
          minWidth: 88,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'tabular-nums',
              row.original.account.isGroup
                ? 'font-medium'
                : 'text-muted-foreground',
            )}
          >
            {row.original.account.number}
          </span>
        ),
      },
      {
        id: 'name',
        header: t('accounting.chart.preview.name'),
        enableSorting: false,
        enableHiding: false,
        meta: {
          label: t('accounting.chart.preview.name'),
          plain: true,
          wrap: true,
          fitWidth: 280,
          minWidth: 200,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 truncate',
              row.original.account.isGroup && 'font-medium',
              row.original.account.problem && 'text-destructive',
            )}
            title={label(row.original.account)}
          >
            {row.original.account.name}
          </span>
        ),
      },
      {
        id: 'root',
        header: t('accounting.chart.preview.root'),
        enableSorting: false,
        meta: {
          label: t('accounting.chart.preview.root'),
          plain: true,
          autoHide: 2,
          wrap: true,
          fitWidth: 110,
          minWidth: 96,
        },
        cell: ({ row }) =>
          row.original.account.rootType
            ? rootLabel(row.original.account.rootType)
            : null,
      },
      {
        id: 'use',
        header: t('accounting.chart.preview.use'),
        enableSorting: false,
        meta: {
          label: t('accounting.chart.preview.use'),
          plain: true,
          autoHide: 1,
          wrap: true,
          fitWidth: 160,
          minWidth: 140,
        },
        cell: ({ row }) =>
          row.original.account.accountType
            ? typeLabel(row.original.account.accountType)
            : null,
      },
    ],
    [t, hasLines, rootLabel, typeLabel],
  );

  const treeProps = useMemo<DataTableTree<Row>>(
    () => ({
      column: 'name',
      row: (record) => ({
        depth: record.depth,
        hasChildren: record.hasChildren,
        open: record.open,
        tinted: record.tinted,
        label: label(record.account),
      }),
      onToggle: (record) => toggle(record.account.key),
      label: t('accounting.chart.preview.treeLabel'),
      ...(scroll ? { scrollTo: scroll } : {}),
      onOpenAll: openAll,
      onCloseAll: closeAll,
    }),
    [t, toggle, scroll, openAll, closeAll],
  );

  return (
    <DataTable<Row>
      tableId={null}
      columns={columns}
      data={rows}
      getRowId={(record) => record.id}
      pagination={false}
      sortableColumns={[]}
      tree={phone ? undefined : treeProps}
      renderCard={(row) => {
        const record = row.original;
        return (
          <div
            data-tree-row={record.account.key}
            className={cn(
              'flex items-stretch rounded-lg border bg-card text-sm',
              record.tinted && 'bg-accent',
            )}
            style={{ marginLeft: `${Math.min(record.depth, 4) * 0.75}rem` }}
          >
            <div className='flex min-w-0 flex-1 flex-col px-3 py-2'>
              <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums'>
                {record.account.line !== null ? (
                  <span
                    className={cn(
                      record.account.problem && 'font-medium text-destructive',
                    )}
                  >
                    {t('accounting.chart.preview.lineShort', {
                      line: record.account.line,
                    })}
                  </span>
                ) : null}
                {record.account.number}
              </span>
              <span
                className={cn(
                  'break-words',
                  record.account.isGroup && 'font-medium',
                  record.account.problem && 'text-destructive',
                )}
              >
                {record.account.name}
              </span>
            </div>
            {record.hasChildren ? (
              <button
                type='button'
                aria-expanded={record.open}
                aria-label={t(
                  record.open
                    ? 'dataTable.tree.collapse'
                    : 'dataTable.tree.expand',
                  { name: label(record.account) },
                )}
                className='grid w-11 shrink-0 place-items-center text-muted-foreground'
                onClick={() => toggle(record.account.key)}
              >
                {record.open ? (
                  <ChevronDown aria-hidden className='size-5' />
                ) : (
                  <ChevronRight aria-hidden className='size-5' />
                )}
              </button>
            ) : null}
          </div>
        );
      }}
      listState={rows.length ? 'ready' : 'empty'}
      emptyState={
        <p className='p-4 text-sm text-muted-foreground'>
          {t('accounting.chart.preview.empty')}
        </p>
      }
    />
  );
}
