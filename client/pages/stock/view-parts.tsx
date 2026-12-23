/**
 * The pieces the views of the stock records share (de-bai-man-xem.md): the read table of lines and its cells. The left column
 * and the totals are each record's own.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ShortItem, ShortTable } from '#components/short-form';
import { Button } from '#components/ui/button';

import { formatAmount, type LineDraft } from '../catalogs/form-model.js';

export function useViewText(): {
  readonly money: (value: unknown) => string;
  readonly qty: (value: unknown) => string;
} {
  const { i18n } = useTranslation();
  const say = (value: number): string =>
    formatAmount(String(value), i18n.language);
  return {
    money: (value) => say(Math.round(Number(value) || 0)),
    qty: (value) => say(Math.round((Number(value) || 0) * 1000) / 1000),
  };
}

export function viewItem(code: string, name: string): ReactElement {
  return (
    <ShortItem itemCode={code} title={name}>
      <span data-short-item-name>{name}</span>
    </ShortItem>
  );
}

/** The pages under a table the server answers a page at a time; nothing when there is one page. */
export function ViewPager({
  page,
  pageSize,
  total,
  onPage,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPage: (page: number) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={t('listToolbar.pager.label')}
      className='flex items-center justify-end gap-2 text-13 text-muted-foreground'
    >
      <span className='tabular-nums'>
        {t('dataTable.pageOf', { page, pageCount: pages })}
      </span>
      <Button
        variant='outline'
        size='icon'
        className='pointer-coarse:size-11'
        aria-label={t('dataTable.previousPage')}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button
        variant='outline'
        size='icon'
        className='pointer-coarse:size-11'
        aria-label={t('dataTable.nextPage')}
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}

export function ViewLines({
  tableId,
  rows,
  columns,
  cell,
  nameOf,
  shortCardColumns,
}: {
  /** The columns a phone's card shows, each under its name; default: the quantity and the money. */
  readonly shortCardColumns?: readonly string[];
  readonly tableId: string;
  readonly rows: readonly LineDraft[];
  readonly columns: readonly DocLineColumn[];
  readonly cell: (row: LineDraft, key: string) => ReactNode;
  readonly nameOf: (row: LineDraft) => string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ShortTable>
      <DocLines<LineDraft & { readonly id: string }>
        mode='view'
        short
        tableId={tableId}
        shortCardColumns={shortCardColumns}
        shortCardLabels={Boolean(shortCardColumns)}
        rows={rows.map((row) => ({ ...row, id: row.key }))}
        columns={[...columns]}
        renderCell={(row, column) => cell(row, column.key)}
        cellDeps={[rows, columns, cell]}
        rowLabel={(_row, index) =>
          t('stockScreens.entry.lines.rowLabel', { number: index + 1 })
        }
        rowTitle={(row) => nameOf(row)}
      />
    </ShortTable>
  );
}
