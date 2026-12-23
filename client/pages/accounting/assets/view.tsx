/**
 * The views of a fixed asset card and of a movement that are no longer drafts, in a project of short forms without Kế toán
 * (mau-that/xem-tai-san, xem-dieu-chuyen). The card's main content is its movements (`movements.tsx`).
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, Factory } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import type { DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import { draftOf, textOf, type LineDraft } from '../../catalogs/form-model.js';
import { ViewLines } from '../../stock/view-parts.js';
import { askedOf, moveOf } from './movement-model.js';
import { MOVEMENT_LINES } from './model.js';
import { ReceiptLink } from './receipt-link.js';
import { AssetStationFact } from '../../manufacturing/short/machine.js';

const PEOPLE_SOURCE = 'documents/assetMovement/options/assets.toEmployee';

const nameIn = (page: RecordPageContextValue, type: string, id: string): string =>
  textOf(page.bundle.refs?.catalogs?.[type]?.[id]?.name);

export function AssetViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const image = textOf(record.image);
  const holder = textOf(record.custodian);
  const unit = textOf(record.department);
  const receipt = textOf(record.purchaseReceipt);
  return (
    <>
      <div className='flex h-44 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground'>
        {image ? (
          <img
            src={image}
            alt={textOf(record.assetName)}
            className='size-full object-contain'
          />
        ) : (
          <Factory aria-hidden className='size-12' />
        )}
      </div>
      <ShortFacts>
        <AssetStationFact assetId={textOf(record.id)} />
        <ViewFact label={t('stockShort.view.place')}>
          {nameIn(page, 'location', textOf(record.location))}
        </ViewFact>
        <ViewFact
          label={t('stockShort.move.holder')}
          empty={t('stockShort.view.nobody')}
        >
          {page.bundle.refs?.users?.[holder]}
        </ViewFact>
        <ViewFact label={t('stockShort.view.unit')} empty={t('stockShort.view.none')}>
          {page.bundle.refs?.units?.[unit]}
        </ViewFact>
        <ViewFact label={t('stockShort.view.serial')} empty={t('stockShort.view.none')}>
          {textOf(record.serialNumber)}
        </ViewFact>
        <ViewFact label={t('stockShort.view.ready')}>
          {dayText(textOf(record.availableForUseDate))}
        </ViewFact>
        {receipt ? (
          <ViewFact label={t('stockShort.view.fromReceipt')}>
            <ReceiptLink id={receipt} />
          </ViewFact>
        ) : null}
      </ShortFacts>
    </>
  );
}

const rowsOfMovement = (
  page: RecordPageContextValue,
  description: DocumentTypeDescription,
): readonly LineDraft[] =>
  (
    draftOf(description, page.bundle.record).lines[MOVEMENT_LINES] ?? []
  ).map((row) => askedOf(row, textOf(page.bundle.record.purpose)));

/** The names of the people the lines name, asked once where the page does not carry them. */
function usePeople(
  page: RecordPageContextValue,
  rows: readonly LineDraft[],
): Readonly<Record<string, string>> {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, string>>>({});
  const known = { ...found, ...page.bundle.refs?.users };
  const unnamed = [
    ...new Set(
      rows.flatMap((row) => {
        const move = moveOf(row);
        return [move.fromHolder, move.toHolder].filter(
          (id) => id && !known[id],
        );
      }),
    ),
  ].join(',');
  useEffect(() => {
    if (!unnamed) return;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: PEOPLE_SOURCE,
        query: { ids: unnamed },
      })
      .then(({ data }) => {
        if (live)
          setFound((held) => ({
            ...held,
            ...Object.fromEntries(data.map((one) => [one.id, one.name])),
          }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, unnamed]);
  return known;
}

export function MovementViewLeft({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const rows = rowsOfMovement(page, description);
  const people = usePeople(page, rows);
  const record = page.bundle.record;
  const moves = rows.map(moveOf);
  /** One name when every changed line agrees; "nhiều nơi", or "giữ nguyên" when none changed. */
  const common = (
    values: readonly string[],
    name: (id: string) => string,
    nobody: string,
  ): string => {
    const set = [...new Set(values)];
    if (!set.length) return t('stockShort.move.keep');
    if (set.length > 1) return t('stockShort.view.several');
    return set[0] ? name(set[0]) : nobody;
  };
  const at = new Date(textOf(record.transactionDate));
  return (
    <ShortFacts>
      <ViewFact label={t('stockShort.move.newPlace')}>
        {common(
          moves.filter((move) => move.placeChanged).map((move) => move.to),
          (id) => nameIn(page, 'location', id),
          '',
        )}
      </ViewFact>
      <ViewFact label={t('stockShort.move.newHolder')}>
        {common(
          moves
            .filter((move) => move.holderChanged)
            .map((move) => move.toHolder),
          (id) => people[id] ?? '',
          t('stockShort.move.nobody'),
        )}
      </ViewFact>
      <ViewFact label={t('stockShort.move.date')}>
        {Number.isNaN(at.getTime())
          ? ''
          : new Intl.DateTimeFormat('en-GB', {
              dateStyle: 'short',
              timeStyle: 'short',
            }).format(at)}
      </ViewFact>
      <ViewFact label={t('accounting.assetMovement.fields.purpose')}>
        {t(
          `accounting.assetMovement.options.purpose.${textOf(record.purpose)}`,
        )}
      </ViewFact>
    </ShortFacts>
  );
}

/** The serial numbers of the machines the lines name: two machines of one name are told apart by them. */
function useSerials(rows: readonly LineDraft[]): Readonly<Record<string, string>> {
  const api = useApiClient();
  const [found, setFound] = useState<Readonly<Record<string, string>>>({});
  const ids = [
    ...new Set(rows.map((row) => row.values.asset ?? '').filter(Boolean)),
  ].join(',');
  useEffect(() => {
    if (!ids) return;
    let live = true;
    // One read a card: the list of cards does not filter on ids, and a movement names a handful.
    void Promise.all(
      ids.split(',').map((id) =>
        api
          .request<{ data: { serialNumber?: string | null } }>({
            path: `documents/asset/records/${encodeURIComponent(id)}`,
          })
          .then(({ data }) => [id, data.serialNumber ?? ''] as const)
          // A person who may not read the card sees the name alone.
          .catch(() => [id, ''] as const),
      ),
    ).then((pairs) => {
      if (live) setFound(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [api, ids]);
  return found;
}

export function MovementViewMain({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const rows = rowsOfMovement(page, description);
  const people = usePeople(page, rows);
  const serials = useSerials(rows);
  const nameOf = (row: LineDraft): string =>
    row.values.assetName || nameIn(page, 'asset', row.values.asset ?? '');
  const columns: DocLineColumn[] = [
    { key: 'asset', header: t('stockShort.view.asset'), role: 'name' },
    {
      key: 'place',
      header: t('stockShort.move.place'),
      role: 'text',
      width: '320px',
    },
    {
      key: 'holder',
      header: t('stockShort.move.holder'),
      role: 'text',
      width: '260px',
    },
  ];
  const change = (before: string, after: string, changed: boolean): ReactNode =>
    changed ? (
      <span className='flex min-w-0 flex-wrap items-center gap-2'>
        <span className='text-muted-foreground'>{before}</span>
        <ArrowRight aria-hidden className='size-4 text-muted-foreground' />
        <b>{after}</b>
      </span>
    ) : (
      <span className='flex min-w-0 flex-wrap items-baseline gap-2'>
        <span>{before}</span>
        <span className='text-12 text-muted-foreground'>
          {t('stockShort.view.kept')}
        </span>
      </span>
    );
  const cell = (row: LineDraft, key: string): ReactNode => {
    const move = moveOf(row);
    if (key === 'asset')
      return (
        <span className='flex min-w-0 flex-col gap-1'>
          <b className='break-words'>{nameOf(row)}</b>
          {serials[row.values.asset ?? ''] ? (
            <span className='text-13 text-muted-foreground break-words'>
              {serials[row.values.asset ?? '']}
            </span>
          ) : null}
          {/* A phone's card shows the name only: what changed is said under it. */}
          <span className='text-13 sm:hidden'>
            {change(
              nameIn(page, 'location', move.from),
              nameIn(page, 'location', move.to),
              move.placeChanged,
            )}
          </span>
        </span>
      );
    if (key === 'place')
      return change(
        nameIn(page, 'location', move.from),
        nameIn(page, 'location', move.to),
        move.placeChanged,
      );
    const holder = (id: string): string =>
      id ? (people[id] ?? '') : t('stockShort.view.nobody');
    return change(
      holder(move.fromHolder),
      holder(move.toHolder),
      move.holderChanged,
    );
  };
  return (
    <div data-slot='view-main' className='flex min-h-0 flex-1 flex-col gap-3'>
      <ViewLines
        tableId='assets.movementView'
        rows={rows}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
    </div>
  );
}
