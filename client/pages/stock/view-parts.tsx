/**
 * The pieces the views of the stock records share (de-bai-man-xem.md): the read table of lines and its cells. The left column
 * and the totals are each record's own.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ShortItem, ShortTable } from '#components/short-form';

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

export function ViewLines({
  tableId,
  rows,
  columns,
  cell,
  nameOf,
}: {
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
