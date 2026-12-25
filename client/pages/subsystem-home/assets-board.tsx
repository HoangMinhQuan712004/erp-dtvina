/**
 * The overview of Tài sản on the short screens (de-bai-tong-quan.md, mock tq-cuoi-tai-san): the workshop in the middle,
 * the cards and the movements not yet confirmed beside it, and under them the rows of the one picked. The server says
 * every count and row.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  Armchair,
  ChevronLeft,
  Box,
  ChevronRight,
  Drill,
  Factory,
  Fan,
  Forklift,
  MapPin,
  Monitor,
  PaintBucket,
  Plus,
  Printer,
  Truck,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { ASSET_ART } from '#components/module-board/art-assets';
import '../../components/module-board/board.css';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../routing/document-view-access.js';

type Step = 'places' | 'drafts' | 'movements';

interface Place {
  readonly id: string;
  readonly name: string | null;
  readonly count: number;
  readonly assets: readonly {
    readonly id: string;
    readonly name: string;
    readonly image: string | null;
    readonly kind: string;
  }[];
  readonly holders: readonly { readonly id: string; readonly name: string }[];
  readonly moreHolders: number;
}

interface Paper {
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  readonly name: string;
  readonly more: number;
  readonly place: string | null;
  readonly holder: string | null;
  readonly bought?: boolean;
}

interface Board {
  readonly inService?: { readonly assets: number; readonly places: number };
  readonly drafts?: number;
  readonly bought?: number;
  readonly movements?: number;
  readonly open: Step;
  readonly places: readonly Place[];
  readonly rows: readonly Paper[];
}

const ASSETS = '/fixed-assets/assets';
const MOVEMENTS = '/fixed-assets/asset-movements';

const listOf = (path: string, filter: readonly object[]): string =>
  `${path}?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`;

const Art = ({
  svg,
  className,
}: {
  readonly svg: string;
  readonly className: string;
}): ReactElement => (
  <span
    className={cn('block [&>svg]:size-full', className)}
    dangerouslySetInnerHTML={{ __html: svg }}
  />
);

/** The drawing of a card with no photo, by what its name or category says it is. */
const MACHINES: readonly (readonly [RegExp, typeof Factory])[] = [
  [/xe nâng|forklift|叉车/iu, Forklift],
  [/máy in|printer|打印/iu, Printer],
  [/máy tính|laptop|computer|电脑/iu, Monitor],
  [/nén khí|compressor|quạt|điều hoà|điều hòa|空压/iu, Fan],
  [/khoan|phay|tiện|cnc|drill|钻|铣/iu, Drill],
  [/(^|\s)xe(\s|$)|ô tô|truck|vehicle|车/iu, Truck],
  [/khuôn|mold|模/iu, Box],
  [/khuấy|sơn|mixer|搅拌|喷/iu, PaintBucket],
  [/bàn|ghế|tủ|desk|chair|家具/iu, Armchair],
];

const machineOf = (words: string): typeof Factory =>
  MACHINES.find(([pattern]) => pattern.test(words))?.[1] ?? Factory;

export function AssetsBoard(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = params.get('step');
  const known =
    asked === 'places' || asked === 'drafts' || asked === 'movements';
  const read = useListData<{ data: Board }>(
    `assets/home/board${known ? `?step=${asked}` : ''}`,
    {
      keepPreviousData: true,
      scopes: ['documents/asset', 'documents/assetMovement'],
    },
  );
  const canAdd = useDocumentCan('asset', 'create').can;
  const canUse = useDocumentCan('asset', 'submit').can;
  const canConfirm = useDocumentCan('assetMovement', 'submit').can;
  const board = read.data?.data;
  if (!board && read.error)
    return (
      <div className='module-board' data-module='assets'>
        <div className='mb-inner'>
          <div
            role='alert'
            className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'
          >
            {t('accountingReports.home.failed')}
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={read.reload}
            >
              {t('accountingReports.states.retry')}
            </Button>
          </div>
        </div>
      </div>
    );
  const open: Step = board?.open ?? 'places';
  const pick = (step: Step): void =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('step', step);
        return next;
      },
      { replace: true },
    );
  const waiting = (board?.drafts ?? 0) + (board?.movements ?? 0);
  const none = board?.inService?.assets === 0 && waiting === 0;

  const side = (step: 'drafts' | 'movements', count: number): ReactElement => (
    <button
      type='button'
      aria-pressed={open === step}
      onClick={() => pick(step)}
      className='flex min-h-16 min-w-0 items-center gap-2 rounded-2xl border bg-card p-2 text-left shadow-sm aria-pressed:border-primary aria-pressed:ring-4 aria-pressed:ring-primary/15 sm:flex-col sm:items-start sm:p-4'
    >
      <Art
        svg={ASSET_ART[step]}
        className='size-12 shrink-0 sm:size-16 @min-[56rem]/board:size-24'
      />
      <span className='grid min-w-0 sm:gap-2'>
        <span className='text-14 font-semibold sm:text-16'>
          {t(`stockShort.board.${step}.name`)}
        </span>
        <span className='flex items-baseline gap-2 text-13 text-muted-foreground sm:text-sm'>
          <b className='text-2xl text-foreground tabular-nums'>{count}</b>
          {t(
            step === 'drafts' && board?.bought
              ? 'stockShort.board.toUse'
              : 'stockShort.board.unconfirmed',
          )}
        </span>
      </span>
    </button>
  );

  // Two pictures a line at least: a narrow table stacked them one under another.
  const thumbs = (place: Place): ReactNode => (
    <span className='flex min-w-24 flex-wrap items-center gap-2'>
      {place.assets.map((asset) => (
        <Link
          key={asset.id}
          to={`${ASSETS}/${encodeURIComponent(asset.id)}`}
          title={asset.name}
          aria-label={asset.name}
          className='flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground'
        >
          {asset.image ? (
            <img src={asset.image} alt='' className='size-full object-cover' />
          ) : (
            (() => {
              const Machine = machineOf(`${asset.name} ${asset.kind}`);
              return <Machine aria-hidden className='size-5' />;
            })()
          )}
        </Link>
      ))}
      {place.count > place.assets.length ? (
        <span className='text-13 text-muted-foreground'>
          {t('stockShort.board.moreAssets', {
            count: place.count - place.assets.length,
          })}
        </span>
      ) : null}
    </span>
  );

  const placeList = (id: string): string =>
    listOf(ASSETS, [{ field: 'location', op: 'eq', value: id }]);

  return (
    <div className='module-board' data-module='assets'>
      <div className='mb-inner'>
        <div className='mb-4 flex min-h-10 items-center justify-between gap-3'>
          <h1 className='text-xl font-bold tracking-tight @min-[700px]/board:text-[28px] @min-[700px]/board:leading-9'>
            {board ? (
              t('homeBoard.waiting', { count: waiting })
            ) : (
              <Skeleton className='h-7 w-56' />
            )}
          </h1>
          {canAdd ? (
            <Button
              type='button'
              variant='outline'
              className='h-10 rounded-[10px] bg-card px-4 text-primary pointer-coarse:h-11'
              onClick={() => void navigate(`${ASSETS}/new`)}
            >
              <Plus data-icon='inline-start' />
              {t('stockShort.board.add')}
            </Button>
          ) : null}
        </div>

        {board ? (
          <div className='mb-4 grid grid-cols-2 items-center gap-3 @min-[56rem]/board:flex'>
            {board.drafts === undefined ? null : (
              <div
                className={cn(
                  'order-2 grid @min-[56rem]/board:order-none',
                  board.inService
                    ? '@min-[56rem]/board:w-52 @min-[56rem]/board:shrink-0'
                    : '@min-[56rem]/board:flex-1',
                  board.movements === undefined && 'col-span-2',
                )}
              >
                {side('drafts', board.drafts)}
              </div>
            )}
            {board.drafts === undefined || !board.inService ? null : (
              <span
                aria-hidden
                className='hidden w-20 shrink-0 items-center text-(--mb-line) @min-[56rem]/board:flex'
              >
                <span className='h-0.5 flex-1 bg-current' />
                <ChevronRight className='-ml-2.5 size-5' />
              </span>
            )}
            {board.inService ? (
              <button
                type='button'
                aria-pressed={open === 'places'}
                onClick={() => pick('places')}
                className='order-1 col-span-2 flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm aria-pressed:border-primary aria-pressed:ring-4 aria-pressed:ring-primary/15 @min-[56rem]/board:order-none @min-[56rem]/board:flex-1'
              >
                <Art
                  svg={ASSET_ART.places}
                  className='aspect-[560/194] w-full px-2 pt-2'
                />
                <span className='flex items-baseline justify-between gap-3 border-t px-5 py-3'>
                  <span className='text-16 font-semibold'>
                    {t('stockShort.board.have')}
                  </span>
                  <span className='flex items-baseline gap-2 text-sm text-muted-foreground'>
                    <b className='text-2xl text-foreground tabular-nums'>
                      {board.inService.assets}
                    </b>
                    {t('stockShort.board.atPlaces', {
                      count: board.inService.places,
                    })}
                  </span>
                </span>
              </button>
            ) : null}
            {board.movements === undefined || !board.inService ? null : (
              <span
                aria-hidden
                className='hidden w-20 shrink-0 items-center text-(--mb-line) @min-[56rem]/board:flex'
              >
                <ChevronLeft className='-mr-2.5 size-5' />
                <span className='h-0.5 flex-1 bg-current' />
                <ChevronRight className='-ml-2.5 size-5' />
              </span>
            )}
            {board.movements === undefined ? null : (
              <div
                className={cn(
                  'order-3 grid @min-[56rem]/board:order-none',
                  board.inService
                    ? '@min-[56rem]/board:w-52 @min-[56rem]/board:shrink-0'
                    : '@min-[56rem]/board:flex-1',
                  board.drafts === undefined && 'col-span-2',
                )}
              >
                {side('movements', board.movements)}
              </div>
            )}
          </div>
        ) : (
          <Skeleton className='mb-4 h-56 w-full rounded-2xl' />
        )}

        {none ? (
          <section
            data-slot='assets-none'
            className='grid justify-items-center gap-3 rounded-2xl border bg-card p-8 text-center shadow-sm'
          >
            <Factory aria-hidden className='size-10 text-muted-foreground' />
            <h2 className='text-16 font-semibold'>
              {t('stockShort.board.noneTitle')}
            </h2>
            <p className='max-w-md text-sm text-muted-foreground'>
              {t('stockShort.board.noneText')}
            </p>
            {canAdd ? (
              <Button
                type='button'
                className='pointer-coarse:h-11'
                onClick={() => void navigate(`${ASSETS}/new`)}
              >
                <Plus data-icon='inline-start' />
                {t('stockShort.board.add')}
              </Button>
            ) : null}
          </section>
        ) : board ? (
          // A phone does not box the list in one big card (mock tq-cuoi-dien-thoai).
          <section className='overflow-hidden rounded-2xl border bg-card shadow-sm @max-[700px]/board:overflow-visible @max-[700px]/board:rounded-none @max-[700px]/board:border-0 @max-[700px]/board:bg-transparent @max-[700px]/board:shadow-none'>
            <header className='flex min-h-13.5 flex-wrap items-center gap-3 border-b py-2 pr-4.5 pl-3.5 @max-[700px]/board:border-0 @max-[700px]/board:p-0'>
              <Art
                svg={ASSET_ART.factory}
                className='size-11 shrink-0 @max-[700px]/board:hidden'
              />
              <h2 className='min-w-0 flex-1 text-16 font-bold'>
                {t(
                  open === 'drafts' && board.bought
                    ? 'stockShort.board.toUseTitle'
                    : `stockShort.board.${open}.title`,
                )}
              </h2>
              <Link
                to={
                  open === 'places'
                    ? ASSETS
                    : listOf(open === 'drafts' ? ASSETS : MOVEMENTS, [
                        { field: 'status', op: 'eq', value: 'draft' },
                      ])
                }
                className='inline-flex items-center gap-1 text-sm font-semibold text-primary pointer-coarse:min-h-11'
              >
                <span className='@max-[700px]/board:hidden'>
                  {t(
                    open === 'movements'
                      ? 'stockShort.board.openMovements'
                      : 'stockShort.board.openAssets',
                  )}
                </span>
                <span className='@min-[700px]/board:hidden'>
                  {t('homeBoard.openShort')}
                </span>
                <ChevronRight className='size-4' />
              </Link>
            </header>
            {(open === 'places' ? board.places : board.rows).length === 0 ? (
              <p className='p-6 text-center text-muted-foreground'>
                {t('homeBoard.empty')}
              </p>
            ) : open === 'places' ? (
              <>
                <div className='hidden @min-[700px]/board:block'>
                  <Table>
                    <TableHeader className='[&_th]:h-9 [&_th]:text-xs'>
                      <TableRow>
                        <TableHead>{t('stockShort.move.place')}</TableHead>
                        <TableHead>{t('stockShort.board.machines')}</TableHead>
                        <TableHead className='text-right'>
                          {t('stockShort.board.count')}
                        </TableHead>
                        <TableHead>{t('stockShort.move.holder')}</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {board.places.map((place) => (
                        <TableRow key={place.id}>
                          <TableCell>
                            <span className='flex items-center gap-3 font-semibold'>
                              <span className='flex size-10 shrink-0 items-center justify-center rounded-lg bg-(--mb-pale) text-(--mb-main)'>
                                <MapPin aria-hidden className='size-5' />
                              </span>
                              {place.name ?? t('stockShort.board.noPlace')}
                            </span>
                          </TableCell>
                          <TableCell>{thumbs(place)}</TableCell>
                          <TableCell className='text-right font-semibold tabular-nums'>
                            {place.count}
                          </TableCell>
                          <TableCell>
                            {place.holders.length ? (
                              <span className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                                {place.holders.map((holder) => (
                                  <span
                                    key={holder.id}
                                    className='inline-flex items-center gap-2'
                                  >
                                    <PersonAvatar
                                      id={holder.id}
                                      name={holder.name}
                                      size={32}
                                      decorative
                                    />
                                    {holder.name}
                                  </span>
                                ))}
                                {place.moreHolders ? (
                                  <span className='text-muted-foreground'>
                                    {t('stockShort.board.morePeople', {
                                      count: place.moreHolders,
                                    })}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className='text-muted-foreground'>
                                {t('stockShort.board.nobody')}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className='text-right'>
                            {place.id ? (
                              <Link
                                to={placeList(place.id)}
                                className='inline-flex items-center font-semibold text-primary pointer-coarse:min-h-11'
                              >
                                {t('stockShort.board.see')}
                              </Link>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ul className='grid gap-2 pt-2 @min-[700px]/board:hidden'>
                  {board.places.map((place) => (
                    // The whole card opens the place's machines; a picture opens its own card.
                    <li
                      key={place.id}
                      className='relative grid gap-3 rounded-xl border bg-card p-3'
                    >
                      <span className='flex items-center gap-3'>
                        <span className='flex size-11 shrink-0 items-center justify-center rounded-lg bg-(--mb-pale) text-(--mb-main)'>
                          <MapPin aria-hidden className='size-5' />
                        </span>
                        <span className='min-w-0 flex-1'>
                          <Link
                            to={place.id ? placeList(place.id) : ASSETS}
                            className='block truncate font-semibold after:absolute after:inset-0'
                          >
                            {place.name ?? t('stockShort.board.noPlace')}
                          </Link>
                          <span className='block truncate text-13 text-muted-foreground'>
                            {place.holders[0]?.name ??
                              t('stockShort.board.nobody')}
                            {place.holders.length + place.moreHolders > 1
                              ? ` ${t('stockShort.board.morePeople', { count: place.holders.length + place.moreHolders - 1 })}`
                              : ''}
                          </span>
                        </span>
                        <span className='flex shrink-0 items-baseline gap-1 text-13 text-muted-foreground'>
                          <b className='text-xl text-foreground tabular-nums'>
                            {place.count}
                          </b>
                          {t('stockShort.board.unit', { count: place.count })}
                        </span>
                      </span>
                      <span className='border-t pt-3'>
                        {/* The pictures keep their own width, so the rest of the card still opens the place. */}
                        <span className='relative z-10 block w-fit'>
                          {thumbs(place)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ul className='divide-y'>
                {board.rows.map((row) => (
                  <li
                    key={row.id}
                    className='flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3'
                  >
                    <span className='w-24 text-sm text-muted-foreground tabular-nums'>
                      {dayText(row.date ?? '')}
                    </span>
                    <span className='min-w-0 flex-1 basis-48'>
                      <b className='block truncate'>
                        {row.name}
                        {row.more ? (
                          <span className='font-normal text-muted-foreground'>
                            {' '}
                            {t('stockShort.board.moreAssets', {
                              count: row.more,
                            })}
                          </span>
                        ) : null}
                      </b>
                      <span className='block truncate text-13 text-muted-foreground'>
                        {row.number}
                      </span>
                    </span>
                    <span className='basis-40 truncate text-sm'>
                      {row.place}
                    </span>
                    <span className='basis-32 truncate text-sm'>
                      {row.holder}
                    </span>
                    <Button
                      type='button'
                      variant='outline'
                      className='pointer-coarse:h-11'
                      onClick={() =>
                        void navigate(
                          `${open === 'drafts' ? ASSETS : MOVEMENTS}/${encodeURIComponent(row.id)}`,
                        )
                      }
                    >
                      {t(
                        !(open === 'drafts' ? canUse : canConfirm)
                          ? 'stockShort.board.see'
                          : row.bought
                            ? 'stockShort.board.use'
                            : 'stockShort.board.confirm',
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
