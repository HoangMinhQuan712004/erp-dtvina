/** "Việc ở trạm này" (`xem-tram`) and an operation's "Việc": the job cards at it, what is running first. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortItem, ShortTable, SHORT_WIDTH } from '#components/short-form';
import { useListData } from '#hooks/use-list-data';
import { useIsMobile } from '#hooks/use-mobile';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useCardPath } from '../../../project/dtvina/work-order/card-links.js';
import { JOB_CARD_KEY } from '../job-card/model.js';
import { WorkChip } from '../job-card/status.js';

type Row = Readonly<Record<string, unknown>> & { readonly id: string };

const RANK = ['inProgress', 'onHold', 'open', 'completed'];

// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useStationCards(
  stationId: string,
  active: boolean,
  by: 'workstationId' | 'operationId' = 'workstationId',
): readonly Row[] | undefined {
  const filter = JSON.stringify([{ field: by, op: 'eq', value: stationId }]);
  return useListData<{ data: { items: readonly Row[] } }>(
    `documents/${JOB_CARD_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(filter)}`,
    {
      active: active && stationId !== '',
      scopes: [`documents/${JOB_CARD_KEY}`],
    },
  ).data?.data.items.filter((row) => row.workStatus !== 'cancelled');
}

export function StationWork({
  page,
  by = 'workstationId',
}: {
  readonly page: RecordPageContextValue;
  /** An operation's work names the station of each card where a station's names the operation. */
  readonly by?: 'workstationId' | 'operationId';
}): ReactElement {
  const { t, i18n } = useTranslation();
  const phone = useIsMobile();
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const operations = useCatalogRows('operation');
  const stations = useCatalogRows('workstation');
  const second = (row: Row): string =>
    by === 'workstationId'
      ? operations.name(textOf(row.operationId))
      : stations.name(textOf(row.workstationId));
  // Project edition: dtvina, a card without a page leads to its work order.
  const cardPath = useCardPath();
  const cards = useStationCards(textOf(page.bundle.record.id), true, by);
  const rank = (row: Row): number => RANK.indexOf(textOf(row.workStatus));
  const rows = [...(cards ?? [])].sort((a, b) => rank(a) - rank(b));
  const text = (key: string): string =>
    t(`manufacturingShort.stationWork.${key}`);
  const columns: DocLineColumn[] = [
    { key: 'card', header: text('card'), role: 'text', width: '9rem' },
    {
      key: 'operation',
      header: text(by === 'workstationId' ? 'operation' : 'station'),
      role: 'text',
      width: '8rem',
    },
    {
      key: 'item',
      header: text('item'),
      role: 'name',
      width: 'minmax(10rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: text('qty'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    { key: 'status', header: text('status'), role: 'text', width: '7.5rem' },
  ];
  const cell = (row: Row, column: DocLineColumn): ReactElement | string => {
    switch (column.key) {
      case 'card':
        return (
          <Link
            to={cardPath(row)}
            className='font-semibold text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {textOf(row.number)}
          </Link>
        );
      case 'operation':
        return second(row);
      case 'item': {
        const name = items.name(textOf(row.itemId)) || textOf(row.itemName);
        return (
          <ShortItem itemCode={textOf(row.itemId)} title={name}>
            <span data-short-item-name>{name}</span>
          </ShortItem>
        );
      }
      case 'qty':
        return formatAmount(plain(numberOf(row.forQuantity)), i18n.language);
      case 'uom':
        return uoms.name(textOf(row.uomId));
      case 'status':
        return (
          <span className='flex justify-start'>
            <WorkChip status={textOf(row.workStatus)} dot={false} />
          </span>
        );
      default:
        return '';
    }
  };
  if (cards && !rows.length)
    return (
      <p
        role='status'
        className='py-6 text-center text-13 text-muted-foreground'
      >
        {text(by === 'workstationId' ? 'empty' : 'emptyOperation')}
      </p>
    );
  if (phone)
    return (
      <ul
        data-slot='station-work'
        className='divide-y rounded-2xl border bg-card'
      >
        {rows.map((row) => (
          <li key={row.id}>
            <Link to={cardPath(row)} className='grid gap-1 p-3'>
              <span className='flex items-center justify-between gap-3'>
                <b className='text-sm text-primary'>{textOf(row.number)}</b>
                <WorkChip status={textOf(row.workStatus)} dot={false} />
              </span>
              <b className='text-sm'>{second(row)}</b>
              <span className='text-13 text-muted-foreground'>
                {`${items.name(textOf(row.itemId)) || textOf(row.itemName)}, ${formatAmount(plain(numberOf(row.forQuantity as string)), i18n.language)} ${uoms.name(textOf(row.uomId))}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  return (
    <div data-slot='station-work' className='mfg-short min-w-0'>
      <ShortTable>
        <DocLines<Row>
          mode='view'
          short
          shortCardColumns={['item', 'status']}
          tableId={
            by === 'workstationId' ? 'workstation.work' : 'operation.work'
          }
          rows={rows}
          columns={columns}
          renderCell={cell}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => textOf(row.number)}
        />
      </ShortTable>
    </div>
  );
}
