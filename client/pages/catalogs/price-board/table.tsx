/**
 * The table of "Bảng giá": the shared `DataTable`, so it has the head, rows, column settings, filter, saved filters and
 * pager of every other list. Only its price cells are its own (`cells.tsx`). The column ids are those people's saved
 * column settings already name.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  useCallback,
  useMemo,
  type MouseEvent,
  type ReactElement,
} from 'react';

import { DataTable, type DataTableProps } from '#components/data-table';
import { ItemThumb } from '#components/item-photo';
import { marksFor, showNumber } from '#lib/grouped-number';

import { PriceCard } from './cards';
import { PriceBox, RowMenu } from './cells';
import { rowKey, SIDES, type BoardRow, type Levels, type Side } from './model';

const TABLE_ID = 'catalogs.priceBoard';

/** A click beside a box, in its cell, goes into the box: the whole cell is the target. */
function intoBox(event: MouseEvent): void {
  const target = event.target as Element;
  if (target.tagName !== 'TD') return;
  target.querySelector<HTMLInputElement>('input[data-price-side]')?.focus();
}

type Shared = Omit<
  DataTableProps<BoardRow>,
  'tableId' | 'columns' | 'getRowId' | 'rowData' | 'renderCard'
>;

export function PriceTable({
  levels,
  noGroups,
  hideCode,
  ...table
}: Shared & {
  readonly levels: Levels;
  readonly noGroups: boolean;
  readonly hideCode: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const sees = (side: Side): boolean =>
    levels[side] === 'view' || levels[side] === 'edit';
  const buying = sees('buying');
  const selling = sees('selling');
  const editable = SIDES.some((side) => levels[side] === 'edit');

  const columns = useMemo<ColumnDef<BoardRow>[]>(() => {
    const figure = (side: Side): ColumnDef<BoardRow> => ({
      id: side,
      accessorFn: (row) => row[side],
      header: t(`priceBoard.columns.${side}`),
      meta: {
        label: t(`priceBoard.columns.${side}`),
        align: 'end',
        fitWidth: 132,
        minWidth: 112,
      },
      cell: ({ row }) => <PriceBox row={row.original} side={side} />,
    });
    return [
      ...(hideCode
        ? []
        : [
            {
              id: 'code',
              accessorFn: (row) => row.code,
              header: t('documents.columns.code'),
              enableHiding: false,
              meta: {
                label: t('documents.columns.code'),
                fitWidth: 96,
                minWidth: 96,
              },
              cell: ({ row }) => (
                <span className='whitespace-nowrap tabular-nums'>
                  {row.original.code}
                </span>
              ),
            } satisfies ColumnDef<BoardRow>,
          ]),
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: t('priceBoard.columns.item'),
        enableHiding: false,
        meta: {
          label: t('priceBoard.columns.item'),
          fitWidth: 240,
          minWidth: 200,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='flex min-w-0 items-center gap-2'>
            <ItemThumb
              itemId={row.original.item}
              fileId={row.original.imageFileId ?? null}
            />
            <span
              className='line-clamp-2 min-w-0 max-w-96 break-words whitespace-normal'
              title={row.original.name}
            >
              {row.original.name}
            </span>
          </span>
        ),
      },
      ...(noGroups
        ? []
        : [
            {
              id: 'group',
              accessorFn: (row) => row.groupName,
              header: t('priceBoard.columns.group'),
              meta: {
                label: t('priceBoard.columns.group'),
                autoHide: 1,
                fitWidth: 120,
                minWidth: 96,
              },
              cell: ({ row }) => (
                <span
                  className='line-clamp-2 max-w-64 min-w-0 break-words whitespace-normal'
                  title={row.original.groupName ?? undefined}
                >
                  {row.original.groupName}
                </span>
              ),
            } satisfies ColumnDef<BoardRow>,
          ]),
      {
        id: 'uom',
        accessorFn: (row) => row.uomName,
        header: t('priceBoard.columns.uom'),
        meta: {
          label: t('priceBoard.columns.uom'),
          autoHide: 0,
          fitWidth: 96,
          minWidth: 88,
        },
        cell: ({ row }) => row.original.uomName,
      },
      ...(buying
        ? [
            {
              id: 'lastRate',
              accessorFn: (row) => row.lastRate,
              header: t('priceBoard.columns.lastRate'),
              meta: {
                label: t('priceBoard.columns.lastRate'),
                align: 'end',
                autoHide: 2,
                fitWidth: 120,
                minWidth: 110,
              },
              cell: ({ row }) =>
                row.original.lastRate === null ||
                row.original.lastRate === undefined ? null : (
                  <span className='text-muted-foreground tabular-nums'>
                    {showNumber(row.original.lastRate, marksFor(i18n.language))}
                  </span>
                ),
            } satisfies ColumnDef<BoardRow>,
            figure('buying'),
          ]
        : []),
      ...(selling ? [figure('selling')] : []),
      ...(editable
        ? [
            {
              id: 'actions',
              enableHiding: false,
              meta: { label: t('catalogs.common.actions') },
              header: () => (
                <span className='sr-only'>{t('catalogs.common.actions')}</span>
              ),
              cell: ({ row }) => <RowMenu row={row.original} />,
            } satisfies ColumnDef<BoardRow>,
          ]
        : []),
    ];
  }, [t, i18n.language, hideCode, noGroups, buying, selling, editable]);

  const renderCard = useCallback<
    NonNullable<DataTableProps<BoardRow>['renderCard']>
  >(
    (row, card) => (
      <PriceCard
        row={row.original}
        sides={SIDES.filter((side) => (side === 'buying' ? buying : selling))}
        hideCode={hideCode}
        noGroups={noGroups}
        actions={card.actions}
      />
    ),
    [buying, selling, hideCode, noGroups],
  );

  return (
    <div
      onClick={intoBox}
      // A price cell gives its padding to the box, so a row is as high as on the item list.
      // By touch the head is as high as a sortable list's, whose headings are 44px buttons.
      className='contents [&_td:has(input[data-price-side])]:px-1! pointer-coarse:[&_td:has(input[data-price-side])]:py-0! pointer-coarse:[&_th]:h-11!'
    >
      <DataTable<BoardRow>
        {...table}
        tableId={TABLE_ID}
        columns={columns}
        getRowId={rowKey}
        rowData={(row) => ({ row: row.code, uom: row.uomName })}
        sortableColumns={[]}
        renderCard={renderCard}
      />
    </div>
  );
}
