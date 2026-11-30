/* eslint-disable react-refresh/only-export-components -- helpers the tests and the screen config share with the components */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftRight, Plus, TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { RecordLink } from '#components/record-link';
import type { RecordPageContextValue } from '#components/record-page/context';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ReadTable, type ReadColumn } from '../recurring/read-table.js';
import { MOVEMENT_KEY, MOVEMENT_PATH } from './model.js';

/** One movement of a card as the document list answers. */
export interface MovementRow {
  readonly id: string;
  readonly number?: string | null;
  readonly status: string;
  readonly purpose?: string | null;
  readonly transactionDate?: string | null;
}

const MOVEMENTS_PATH = `/accounting${MOVEMENT_PATH}`;

/** The movements of one card, newest first, cancelled ones included (the tab shows them by their status). */
export function useAssetMovements(assetId: string): {
  readonly rows: readonly MovementRow[] | undefined;
  readonly loading: boolean;
} {
  const filter = JSON.stringify([
    { field: 'assets.asset', op: 'eq', value: assetId },
  ]);
  const read = useListData<{ data: { items: MovementRow[] } }>(
    `documents/${MOVEMENT_KEY}/records?filter=${encodeURIComponent(filter)}&includeCancelled=true&limit=100&sort=-transactionDate`,
    { scopes: [`documents/${MOVEMENT_KEY}`, 'documents/asset'] },
  );
  return { rows: read.data?.data.items, loading: read.data === undefined };
}

/** "dd/mm/yyyy hh:mm" of a stored time in the language of the person, never the ISO text. */
function timeText(value: string | null | undefined, language: string): string {
  if (!value) return '';
  const at = new Date(value);
  return Number.isNaN(at.getTime())
    ? ''
    : new Intl.DateTimeFormat(language, {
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
  const { t, i18n } = useTranslation();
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
          {timeText(row.transactionDate, i18n.language)}
        </span>
      ),
    },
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
            <span className='text-muted-foreground tabular-nums'>
              {timeText(row.transactionDate, i18n.language)}
            </span>
          </div>
        )}
      />
    </div>
  );
}

/**
 * `make_asset_movement` makes the card's first movement (a "Receipt") after the card is approved. When that step fails the card stays
 * approved with the place and the person of its own, and the server only writes a log line. This says so on the card (a failure is
 * never silent) until the card has an approved movement, and offers to make one.
 */
export function ReceiptNotice({
  id,
  approved,
}: {
  readonly id: string;
  readonly approved: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const search = usePageSearch();
  const { rows } = useAssetMovements(id);
  const canCreate = useDocumentCan(MOVEMENT_KEY, 'create').can;
  if (!approved || !rows) return null;
  if (rows.some((row) => row.status === 'approved')) return null;
  return (
    <Alert data-slot='asset-receipt-missing' className='items-start'>
      <TriangleAlert aria-hidden />
      <AlertTitle>
        {t('accounting.assetScreen.receiptMissing.title')}
      </AlertTitle>
      <AlertDescription className='grid gap-2'>
        <span>{t('accounting.assetScreen.receiptMissing.text')}</span>
        {canCreate ? (
          <span>
            <Button
              size='sm'
              variant='outline'
              className='pointer-coarse:min-h-11'
              render={<Link to={newMovementTo(id, search)} />}
              nativeButton={false}
            >
              {t('accounting.assetScreen.receiptMissing.action')}
            </Button>
          </span>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
