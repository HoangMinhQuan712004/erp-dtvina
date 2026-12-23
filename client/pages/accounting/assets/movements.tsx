/* eslint-disable react-refresh/only-export-components -- helpers the tests and the screen config share with the components */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftRight, ArrowRight, Plus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { RecordLink } from '#components/record-link';
import type { RecordPageContextValue } from '#components/record-page/context';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import { MOVEMENT_KEY, MOVEMENT_PATH } from './model.js';

/** One movement of a card, with what it did to this card. */
export interface MovementRow {
  readonly id: string;
  readonly number?: string | null;
  readonly status: string;
  readonly purpose?: string | null;
  readonly transactionDate?: string | null;
  readonly fromPlace: string | null;
  readonly toPlace: string | null;
  readonly fromHolder: string | null;
  readonly toHolder: string | null;
}

const MOVEMENTS_PATH = `/fixed-assets${MOVEMENT_PATH}`;

/** The movements of one card, newest first, cancelled ones included (the tab shows them by their status). */
export function useAssetMovements(assetId: string): {
  readonly rows: readonly MovementRow[] | undefined;
  readonly loading: boolean;
} {
  const read = useListData<{ data: MovementRow[] }>(
    `assets/${encodeURIComponent(assetId)}/movements`,
    { scopes: [`documents/${MOVEMENT_KEY}`, 'documents/asset'] },
  );
  return { rows: read.data?.data, loading: read.data === undefined };
}

/** "dd/mm/yyyy hh:mm" of a stored time in the language of the person, never the ISO text. */
function timeText(value: string | null | undefined): string {
  if (!value) return '';
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(at);
}

/** Where the "Tạo điều chuyển" button leads: the movement form with this card already in its first row. */
export const newMovementTo = (assetId: string, search = ''): string =>
  `${MOVEMENTS_PATH}/new?fromAsset=${encodeURIComponent(assetId)}${search ? `&${search.replace(/^\?/u, '')}` : ''}`;

/** The tab "Điều chuyển" of a card: its movements, and the button that makes one with this card chosen. */
export function MovementsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const id = String(page.bundle.record.id);
  const { rows, loading } = useAssetMovements(id);
  const canCreate = useDocumentCan(MOVEMENT_KEY, 'create').can;
  const approved = page.bundle.record.status === 'approved';
  const open = (row: MovementRow): ReactElement => (
    <RecordLink
      to={{
        pathname: `${MOVEMENTS_PATH}/${encodeURIComponent(row.id)}`,
        search,
      }}
    >
      {row.number ?? t('accounting.assetMovementScreen.draft')}
    </RecordLink>
  );
  const purpose = (row: MovementRow): string =>
    row.purpose
      ? t(`accounting.assetMovement.options.purpose.${row.purpose}`)
      : '';
  // What the movement did to this card: before and after when it changed, one value when it was kept.
  const change = (before: string, after: string): ReactElement =>
    before === after ? (
      <span className='text-muted-foreground'>{before}</span>
    ) : (
      <span className='flex min-w-0 flex-wrap items-center gap-1.5'>
        <span className='text-muted-foreground'>{before}</span>
        <ArrowRight aria-hidden className='size-4 text-muted-foreground' />
        <b>{after}</b>
      </span>
    );
  const place = (row: MovementRow): ReactElement =>
    change(row.fromPlace ?? '', row.toPlace ?? '');
  const holder = (row: MovementRow): ReactElement =>
    change(
      row.fromHolder ?? t('stockShort.view.nobody'),
      row.toHolder ?? t('stockShort.view.nobody'),
    );
  const columns: readonly ReadColumn<MovementRow>[] = [
    {
      id: 'number',
      header: t('accounting.assetMovementScreen.col.number'),
      fit: 140,
      cell: open,
    },
    {
      id: 'purpose',
      header: t('accounting.assetMovement.fields.purpose'),
      fit: 190,
      cell: purpose,
    },
    {
      id: 'transactionDate',
      header: t('accounting.assetMovement.fields.transactionDate'),
      fit: 150,
      cell: (row) => (
        <span className='tabular-nums'>
          {timeText(row.transactionDate)}
        </span>
      ),
    },
    { id: 'place', header: t('stockShort.move.place'), fit: 240, cell: place },
    { id: 'holder', header: t('stockShort.move.holder'), fit: 220, cell: holder },
    {
      id: 'status',
      header: t('accounting.assetMovementScreen.col.status'),
      fit: 110,
      cell: (row) =>
        row.status === 'draft' ||
        row.status === 'approved' ||
        row.status === 'cancelled' ? (
          <StatusBadge status={row.status} size='sm'>
            {t(`docs.statuses.${row.status}`)}
          </StatusBadge>
        ) : null,
    },
  ];
  return (
    <div data-slot='asset-movements' className='grid gap-3 py-1'>
      {approved && canCreate ? (
        <div className='flex justify-end'>
          <Button
            className='pointer-coarse:min-h-11'
            render={<Link to={newMovementTo(id, search)} />}
            nativeButton={false}
            data-action='asset-new-movement'
          >
            <Plus aria-hidden />
            {t('accounting.assetMovementScreen.new')}
          </Button>
        </div>
      ) : null}
      <ReadTable<MovementRow>
        tableId='asset-movements'
        rows={rows}
        loading={loading}
        columns={columns}
        rowId={(row) => row.id}
        empty={{
          icon: ArrowLeftRight,
          title: t('accounting.assetMovementScreen.tabEmptyTitle'),
          text: t('accounting.assetMovementScreen.tabEmptyText'),
        }}
        card={(row) => (
          <div className='grid gap-1 text-sm'>
            {open(row)}
            <span>{purpose(row)}</span>
            <span className='flex flex-wrap gap-x-2'>
              <span>{t('stockShort.move.place')}:</span>
              {place(row)}
            </span>
            <span className='flex flex-wrap gap-x-2'>
              <span>{t('stockShort.move.holder')}:</span>
              {holder(row)}
            </span>
            <span className='text-muted-foreground tabular-nums'>
              {timeText(row.transactionDate)}
            </span>
          </div>
        )}
      />
    </div>
  );
}
