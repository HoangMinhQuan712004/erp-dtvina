/* eslint-disable react-refresh/only-export-components -- the card words the screen config shares with their components */
/**
 * The words of a phone's card in the lists of Tài sản (ban-cuoi S1, S2): a piece of equipment is known by its name, a
 * movement by the machines it takes from one place to another.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight } from 'lucide-react';
import type { ReactElement } from 'react';

import type { DocumentCardParts } from '#components/document-list';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { textOf } from '../../catalogs/form-model.js';

export const ASSET_CARD: DocumentCardParts = {
  title: (record) => textOf(record.assetName) || textOf(record.number),
  body: (record, { refs }) => (
    <span className='flex flex-wrap items-baseline gap-x-3 text-muted-foreground'>
      <span className='tabular-nums'>{textOf(record.number)}</span>
      <span>{refs?.catalogs?.location?.[textOf(record.location)]?.name}</span>
    </span>
  ),
};

interface MovementCardRow {
  readonly id: string;
  readonly assets: readonly string[];
  readonly from: string | null;
  readonly to: string | null;
}

/** The time of a movement as people say it: "09:35 23/12/2026". */
function moment(value: string): string {
  const at = new Date(value);
  if (!value || Number.isNaN(at.getTime())) return '';
  const two = (part: number): string => String(part).padStart(2, '0');
  return `${two(at.getHours())}:${two(at.getMinutes())} ${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`;
}

/** The rows of one page share one read: the same path from every card and cell is asked once. */
function useMovement(
  id: string,
  pageIds: readonly string[],
): MovementCardRow | undefined {
  return useListData<{ data: MovementCardRow[] }>(
    `assets/movement-cards?${new URLSearchParams({ ids: pageIds.slice(0, 100).join(',') })}`,
    { active: pageIds.length > 0, scopes: ['documents/assetMovement'] },
  ).data?.data.find((row) => row.id === id);
}

/** The first machine, and how many go with it. */
function Machines({
  found,
}: {
  readonly found: MovementCardRow | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const [first, ...more] = found?.assets ?? [];
  return first ? (
    <b className='break-words'>
      {first}
      {more.length ? (
        <span className='font-normal text-muted-foreground'>
          {' '}
          {t('stockShort.move.andMore', { count: more.length })}
        </span>
      ) : null}
    </b>
  ) : null;
}

function Route({
  found,
}: {
  readonly found: MovementCardRow | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const place = (value: string | null): string =>
    value === '' ? t('stockShort.view.several') : (value ?? '');
  return found && (found.from !== null || found.to !== null) ? (
    <span className='flex flex-wrap items-center gap-x-2'>
      {found.from !== null && found.from !== found.to ? (
        <>
          <span className='text-muted-foreground'>{place(found.from)}</span>
          <ArrowRight aria-hidden className='size-4 text-muted-foreground' />
        </>
      ) : null}
      <span>{place(found.to)}</span>
    </span>
  ) : null;
}

function MovementLines({
  id,
  at,
  pageIds,
}: {
  readonly id: string;
  readonly at: string;
  readonly pageIds: readonly string[];
}): ReactElement {
  const found = useMovement(id, pageIds);
  return (
    <>
      <Machines found={found} />
      <Route found={found} />
      <span className='text-xs text-muted-foreground tabular-nums'>
        {moment(at)}
      </span>
    </>
  );
}

function MovementCell({
  id,
  pageIds,
  what,
}: {
  readonly id: string;
  readonly pageIds: readonly string[];
  readonly what: 'machines' | 'route';
}): ReactElement | null {
  const found = useMovement(id, pageIds);
  // A table cell keeps one line unless told otherwise: a long name ran into the next column.
  return (
    <span className='block min-w-0 wrap-anywhere whitespace-normal'>
      {what === 'machines' ? (
        <Machines found={found} />
      ) : (
        <Route found={found} />
      )}
    </span>
  );
}

/** The computer's list says what the phone's card says: which machines, from where to where. */
export const MOVEMENT_EXTRAS = {
  columns: [
    {
      id: 'movedAssets',
      titleKey: 'stockShort.view.asset',
      cell: (record: { id: string }, pageIds: readonly string[]) => (
        <MovementCell id={record.id} pageIds={pageIds} what='machines' />
      ),
    },
    {
      id: 'movedRoute',
      titleKey: 'stockShort.move.route',
      cell: (record: { id: string }, pageIds: readonly string[]) => (
        <MovementCell id={record.id} pageIds={pageIds} what='route' />
      ),
    },
  ],
  hidden: ['createdAt'],
} as const;

export const MOVEMENT_CARD: DocumentCardParts = {
  body: (record, { pageIds }) => (
    <MovementLines
      id={record.id}
      at={textOf(record.transactionDate)}
      pageIds={pageIds}
    />
  ),
};

/** A movement is confirmed, nobody approves it. */
export function MovementStatus({
  status,
}: {
  readonly status: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const short = useFeatureOff('fullEntry');
  if (status !== 'draft' && status !== 'approved' && status !== 'cancelled')
    return null;
  if (!short)
    return (
      <StatusBadge status={status} size='sm'>
        {t(`docs.statuses.${status}`)}
      </StatusBadge>
    );
  return (
    <StatusBadge
      size='sm'
      tone={
        status === 'approved'
          ? 'success'
          : status === 'cancelled'
            ? 'danger'
            : 'neutral'
      }
    >
      {status === 'approved'
        ? t('stockShort.view.confirmed')
        : t(`docs.statuses.${status}`)}
    </StatusBadge>
  );
}
