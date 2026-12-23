/**
 * The overview of Tài sản on the short screens (de-bai-tong-quan.md, mock tq-cuoi-tai-san): the workshop in the middle,
 * the cards and the movements not yet confirmed beside it, and under them the rows of the one picked. The server says
 * every count and row.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronRight,
  Factory,
  MapPin,
  Plus,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { ASSET_ART } from '#components/module-board/art-assets';
import '../../components/module-board/board.css';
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
import { SubsystemHomePage } from './home.js';

type Step = 'places' | 'drafts' | 'movements';

interface Place {
  readonly id: string;
  readonly name: string | null;
  readonly count: number;
  readonly assets: readonly {
    readonly id: string;
    readonly name: string;
    readonly image: string | null;
  }[];
  readonly holders: readonly string[];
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
}

interface Board {
  readonly inService?: { readonly assets: number; readonly places: number };
  readonly drafts?: number;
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
  const board = read.data?.data;
  if (!board && read.error) return <SubsystemHomePage />;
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

  const side = (
    step: 'drafts' | 'movements',
    count: number,
  ): ReactElement => (
    <button
      type='button'
      aria-pressed={open === step}
      onClick={() => pick(step)}
      className='flex min-w-0 flex-col items-start gap-2 rounded-2xl border bg-card p-4 text-left shadow-sm aria-pressed:border-primary aria-pressed:ring-4 aria-pressed:ring-primary/15'
    >
      <Art svg={ASSET_ART[step]} className='size-16 @min-[56rem]/board:size-24' />
      <span className='text-base font-semibold'>
        {t(`stockShort.board.${step}.name`)}
      </span>
      <span className='flex items-baseline gap-2 text-sm text-muted-foreground'>
        <b className='text-2xl text-foreground tabular-nums'>{count}</b>
        {t('stockShort.board.unconfirmed')}
      </span>
    </button>
  );

  const thumbs = (place: Place): ReactNode => (
    <span className='flex min-w-0 flex-wrap items-center gap-2'>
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
            <Factory aria-hidden className='size-5' />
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
          <div className='mb-4 grid grid-cols-2 items-center gap-3 @min-[56rem]/board:grid-cols-[minmax(0,13rem)_2rem_minmax(0,1fr)_2rem_minmax(0,13rem)]'>
            {board.drafts === undefined ? null : (
              <div className='order-2 grid @min-[56rem]/board:order-none @min-[56rem]/board:col-start-1 @min-[56rem]/board:row-start-1'>
                {side('drafts', board.drafts)}
              </div>
            )}
            <ArrowRight
              aria-hidden
              className='col-start-2 row-start-1 hidden size-7 text-muted-foreground @min-[56rem]/board:block'
            />
            {board.inService ? (
              <button
                type='button'
                aria-pressed={open === 'places'}
                onClick={() => pick('places')}
                className='order-1 col-span-2 flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm aria-pressed:border-primary aria-pressed:ring-4 aria-pressed:ring-primary/15 @min-[56rem]/board:order-none @min-[56rem]/board:col-span-1 @min-[56rem]/board:col-start-3 @min-[56rem]/board:row-start-1'
              >
                <Art
                  svg={ASSET_ART.places}
                  className='aspect-[560/194] w-full px-2 pt-2'
                />
                <span className='flex items-baseline justify-between gap-3 border-t px-5 py-3'>
                  <span className='text-base font-semibold'>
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
            <ArrowLeftRight
              aria-hidden
              className='col-start-4 row-start-1 hidden size-7 text-muted-foreground @min-[56rem]/board:block'
            />
            {board.movements === undefined ? null : (
              <div className='order-3 grid @min-[56rem]/board:order-none @min-[56rem]/board:col-start-5 @min-[56rem]/board:row-start-1'>
                {side('movements', board.movements)}
              </div>
            )}
          </div>
        ) : (
          <Skeleton className='mb-4 h-56 w-full rounded-2xl' />
        )}

        {board ? (
          <section className='overflow-hidden rounded-2xl border bg-card shadow-sm'>
            <header className='flex min-h-13.5 flex-wrap items-center gap-3 border-b py-2 pr-4.5 pl-3.5'>
              <h2 className='min-w-0 flex-1 text-base font-semibold'>
                {t(`stockShort.board.${open}.title`)}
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
                {t('homeBoard.open')}
                <ChevronRight className='size-4' />
              </Link>
            </header>
            {(open === 'places' ? board.places : board.rows).length === 0 ? (
              <p className='p-6 text-center text-muted-foreground'>
                {t('homeBoard.empty')}
              </p>
            ) : open === 'places' ? (
              <>
                <div className='hidden @min-[48rem]/board:block'>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('stockShort.move.place')}</TableHead>
                        <TableHead>{t('stockShort.view.asset')}</TableHead>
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
                              <MapPin
                                aria-hidden
                                className='size-5 text-muted-foreground'
                              />
                              {place.name ?? t('stockShort.board.noPlace')}
                            </span>
                          </TableCell>
                          <TableCell>{thumbs(place)}</TableCell>
                          <TableCell className='text-right font-semibold tabular-nums'>
                            {place.count}
                          </TableCell>
                          <TableCell>
                            {place.holders.length ? (
                              <span>
                                {place.holders.join(', ')}
                                {place.moreHolders ? (
                                  <span className='text-muted-foreground'>
                                    {' '}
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
                                className='font-semibold text-primary'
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
                <ul className='grid gap-2 p-3 @min-[48rem]/board:hidden'>
                  {board.places.map((place) => (
                    <li key={place.id}>
                      <Link
                        to={place.id ? placeList(place.id) : ASSETS}
                        className='flex min-h-11 items-center justify-between gap-3 rounded-xl border p-3'
                      >
                        <span className='min-w-0'>
                          <b className='block truncate'>
                            {place.name ?? t('stockShort.board.noPlace')}
                          </b>
                          <span className='block truncate text-13 text-muted-foreground'>
                            {place.holders.join(', ') ||
                              t('stockShort.board.nobody')}
                          </span>
                        </span>
                        <b className='text-xl tabular-nums'>{place.count}</b>
                      </Link>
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
                      {t('stockShort.board.confirm')}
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
