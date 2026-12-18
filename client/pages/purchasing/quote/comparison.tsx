import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { GitCompare, Lightbulb, ShoppingBasket } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';
import { Link, useParams } from 'react-router';

import { DocView, type DocMetaItem } from '#components/document-form';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { recordPath } from '#components/record-page/model';
import { RouteChildPage } from '#components/route-child-page';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ORDER_PATH } from '../config.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { WarehouseDialog } from './dialogs.js';
import {
  comparisonPath,
  QUOTATION_PATH,
  QUOTE_SCOPES,
  RFQ_KEY,
  RFQ_PATH,
  type ComparisonCell,
  type ComparisonData,
  type ComparisonRow,
  type Pick,
} from './model.js';
import { useMake } from './record-hooks.js';

const LINK =
  'text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

type Quotation = ComparisonData['quotations'][number];

/** The figures of one screen, in words. */
function useFigures() {
  const { t, i18n } = useTranslation();
  const base = usePurchaseDefaults().companyCurrency;
  const number = (value: number | null | undefined): string =>
    formatAmount(String(Math.round((value ?? 0) * 100) / 100), i18n.language);
  const money = (value: number | null | undefined, currency = base): string =>
    `${number(value)} ${currency === base ? t('purchasingScreens.currency') : currency}`;
  return { number, money };
}

/** One choice of a line: the radio, the price a stock unit, "thấp nhất" and the amount. */
function Choice({
  cell,
  row,
  label,
  onPick,
  priced,
  compact = false,
  expiredOn,
}: {
  readonly cell: ComparisonCell;
  readonly row: ComparisonRow;
  /** The supplier's name, on a phone's card. */
  readonly label: string;
  readonly onPick: (pick: Pick) => void;
  readonly priced: boolean;
  readonly compact?: boolean;
  /** The day an expired quotation ran out, said on a phone's card. */
  readonly expiredOn?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { number } = useFigures();
  if (!cell.quoted || !cell.quotationItemId)
    return (
      <div
        className={cn(
          'flex min-h-11 items-center text-13 text-muted-foreground',
          compact ? 'pl-6.5' : 'px-3 pl-9.5',
        )}
      >
        {compact
          ? t('purchasingQuotes.compare.noneOf', { supplier: label })
          : t('purchasingQuotes.compare.notQuoted')}
      </div>
    );
  const quotationItemId = cell.quotationItemId;
  const lowest = cell.lowest ? (
    <span className='text-12 font-medium whitespace-nowrap text-tone-green-foreground'>
      {t('purchasingQuotes.compare.lowest')}
    </span>
  ) : null;
  return (
    <label
      data-quote-choice={quotationItemId}
      className={cn(
        'flex min-h-11 items-center gap-2.5',
        compact ? 'rounded-md px-1' : 'h-full px-3 py-2',
        cell.selectable ? 'cursor-pointer' : 'cursor-default',
        cell.picked && 'bg-accent ring-[1.5px] ring-primary ring-inset',
      )}
    >
      {priced ? (
        <input
          type='radio'
          className='size-4 shrink-0 accent-primary'
          name={`${compact ? 'card' : 'cell'}-${row.requestItemId}`}
          checked={cell.picked}
          disabled={!cell.selectable}
          onChange={() =>
            onPick({
              requestItemId: row.requestItemId,
              quotationItemId,
            })
          }
          aria-label={`${row.item?.name ?? ''} ${label}`}
        />
      ) : null}
      <span className='min-w-0 flex-1'>
        {compact ? <span className='mr-2'>{label}</span> : null}
        {expiredOn ? (
          <span className='mr-2 text-12 text-tone-rose-foreground'>
            {t('purchasingQuotes.compare.expired', { date: expiredOn })}
          </span>
        ) : null}
        {priced && !compact ? (
          <span className='mr-2 font-semibold tabular-nums'>
            {number(cell.price)}
          </span>
        ) : null}
        {priced ? lowest : t('purchasingQuotes.compare.quoted')}
      </span>
      {priced ? (
        <span
          className={cn(
            'text-right whitespace-nowrap tabular-nums',
            compact ? 'font-semibold' : 'text-muted-foreground',
          )}
        >
          {number(compact ? cell.price : cell.amount)}
        </span>
      ) : null}
    </label>
  );
}

/** What is left to order of a line, and what has been. */
function Needed({ row }: { readonly row: ComparisonRow }): ReactElement {
  const { t } = useTranslation();
  const { number } = useFigures();
  const unit = row.stockUom?.name ?? '';
  return (
    <span className='block text-13 text-muted-foreground tabular-nums'>
      {row.remainingQty > 0
        ? `${number(row.remainingQty)} ${unit}`
        : t('purchasingQuotes.compare.allOrdered')}
      {row.orderedQty > 0 && row.remainingQty > 0 ? (
        <span className='block'>
          {t('purchasingQuotes.compare.ordered', {
            qty: `${number(row.orderedQty)} ${unit}`,
          })}
        </span>
      ) : null}
    </span>
  );
}

function SupplierHead({
  quotation,
}: {
  readonly quotation: Quotation;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <span className='block text-sm font-semibold text-foreground'>
        {quotation.supplier?.name}
      </span>
      <Link
        to={`${QUOTATION_PATH}/${encodeURIComponent(quotation.id)}`}
        className={cn('block tabular-nums', LINK)}
      >
        {quotation.number}
      </Link>
      {quotation.deliveryDays !== null ? (
        <span className='block'>
          {t('purchasingQuotes.compare.delivery', {
            days: quotation.deliveryDays,
          })}
        </span>
      ) : null}
      {quotation.paymentTerms ? (
        <span className='block'>{quotation.paymentTerms.name}</span>
      ) : null}
      {quotation.expired ? (
        <span className='block font-medium text-tone-rose-foreground'>
          {t('purchasingQuotes.compare.expired', {
            date: dayText(quotation.validTill ?? ''),
          })}
        </span>
      ) : quotation.validTill ? (
        <span className='block'>
          {t('purchasingQuotes.compare.validTill', {
            date: dayText(quotation.validTill),
          })}
        </span>
      ) : null}
    </>
  );
}

const sameChoice = (a: readonly Pick[], b: readonly Pick[]): boolean =>
  a.length === b.length &&
  a.every((one) =>
    b.some((other) => other.quotationItemId === one.quotationItemId),
  );

function Comparison({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const noStock = useFeatureOff('stock');
  const warehouses = useCatalogRows('warehouse');
  const { number, money } = useFigures();
  const { working, make } = useMake();
  const [askingWarehouse, setAskingWarehouse] = useState(false);
  const read = useListData<{ data: ComparisonData }>(comparisonPath(id), {
    scopes: QUOTE_SCOPES,
  });
  const request = useListData<{ data: Record<string, unknown> }>(
    recordPath(RFQ_KEY, id),
  );
  const [picks, setPicks] = useState<readonly Pick[]>();
  const [preview, setPreview] = useState<ComparisonData>();
  const turnRef = useRef(0);
  const reload = read.reload;

  // The server adds up the lines a person picked; a later answer is never replaced by an earlier one.
  useEffect(() => {
    if (!picks) return;
    const turn = ++turnRef.current;
    api
      .request<{ data: ComparisonData }>({
        path: comparisonPath(id),
        method: 'POST',
        json: { picks },
      })
      .then(({ data }) => {
        if (turn === turnRef.current) setPreview(data);
      })
      .catch((error: unknown) => {
        if (turn !== turnRef.current) return;
        const found = error as {
          reason?: string;
          metadata?: Record<string, unknown>;
        } | null;
        toaster.show({
          type: 'error',
          title: t(`docs.errors.${found?.reason ?? ''}`, {
            ...found?.metadata,
            defaultValue: t('purchasingQuotes.compare.pickFailed'),
          }),
        });
        // The quotations changed: back to what the server holds now.
        setPicks(undefined);
        setPreview(undefined);
        reload();
      });
  }, [api, id, picks, reload, t, toaster]);

  const data = (picks ? preview : undefined) ?? read.data?.data;
  const record = request.data?.data;

  const head = (
    <PageHeader
      compact
      icon={GitCompare}
      tone='violet'
      title={t('purchasingQuotes.compare.title')}
    />
  );
  if (!data)
    return (
      <PageContainer>
        {head}
        {read.error ? (
          <p className='text-13 text-muted-foreground'>
            {t('purchasingQuotes.compare.loadFailed')}
          </p>
        ) : (
          <Skeleton className='h-60 w-full' />
        )}
      </PageContainer>
    );

  const chosen = picks ?? data.chosen.picks;
  const picked = new Set(chosen.map((one) => one.quotationItemId));
  const rows = data.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({
      ...cell,
      picked: Boolean(cell.quotationItemId && picked.has(cell.quotationItemId)),
    })),
  }));
  const pick = (next: Pick): void =>
    setPicks([
      ...chosen.filter((one) => one.requestItemId !== next.requestItemId),
      next,
    ]);
  const supplierOf = (quotationId: string): string =>
    data.quotations.find((one) => one.id === quotationId)?.supplier?.name ?? '';

  // A phone has no column heads: an expired quotation says so beside its supplier.
  const expiredOn = (quotationId: string): string | undefined => {
    const one = data.quotations.find((found) => found.id === quotationId);
    return one?.expired ? dayText(one.validTill ?? '') : undefined;
  };

  const facts: DocMetaItem[] = [
    {
      key: 'rfq',
      label: t('purchasingQuotes.rfq.one'),
      value: (
        <Link
          to={`${RFQ_PATH}/${encodeURIComponent(id)}`}
          className={cn('tabular-nums', LINK)}
        >
          {data.number}
        </Link>
      ),
    },
    ...(record?.scheduleDate
      ? [
          {
            key: 'needed',
            label: t('purchasingDocs.rfq.fields.scheduleDate'),
            value: dayText(textOf(record.scheduleDate)),
          },
        ]
      : []),
    ...(!noStock && record?.deliveryWarehouse
      ? [
          {
            key: 'warehouse',
            label: t('purchasingDocs.rfq.fields.deliveryWarehouse'),
            value: warehouses.name(record.deliveryWarehouse),
          },
        ]
      : []),
  ];

  const action = data.actions.createOrders;
  // The one thing the machine suggests: buying everything from one supplier (decision 9.4: whenever one quotes it all).
  const single = data.priced
    ? data.singles
        .filter(
          (one) =>
            one.complete &&
            !one.expired &&
            one.difference !== null &&
            one.picks.length > 0 &&
            !sameChoice(one.picks, chosen),
        )
        .sort((a, b) => (a.total ?? 0) - (b.total ?? 0))[0]
    : undefined;
  const suggestion = single
    ? [
        t(
          (single.difference ?? 0) >= 0
            ? 'purchasingQuotes.compare.singleDearer'
            : 'purchasingQuotes.compare.singleCheaper',
          {
            supplier: single.supplier?.name,
            amount: money(Math.abs(single.difference ?? 0), data.currency),
          },
        ),
        single.ordersSaved
          ? t('purchasingQuotes.compare.fewerOrders', {
              count: single.ordersSaved,
            })
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  const order = (warehouse?: string): void =>
    void make(
      `${comparisonPath(id)}/createOrders`,
      { picks: chosen, ...(warehouse ? { warehouse } : {}) },
      ORDER_PATH,
      'purchaseOrder',
    );
  // The totals belong to the choice on screen only once the server has added it up.
  const stale = Boolean(
    picks && (!preview || !sameChoice(preview.chosen.picks, picks)),
  );
  const count = data.chosen.orderCount;
  const singleOf = (quotationId: string) =>
    data.singles.find((one) => one.quotationId === quotationId);

  return (
    <PageContainer>
      {head}
      <DocView facts meta={facts} />
      {single ? (
        <div
          data-slot='comparison-suggestion'
          className='flex flex-wrap items-center gap-3 rounded-lg border border-primary/15 bg-primary/8 px-3 py-2.5 text-13'
        >
          <Lightbulb aria-hidden className='size-4 shrink-0 text-primary' />
          <p className='min-w-48 flex-1 font-medium'>{suggestion}</p>
          <Button
            type='button'
            size='sm'
            variant='outline'
            className='pointer-coarse:h-11'
            onClick={() => setPicks(single.picks)}
          >
            {t('purchasingQuotes.compare.takeAll', {
              supplier: single.supplier?.name,
            })}
          </Button>
        </div>
      ) : null}
      {data.waiting.length ? (
        <p className='text-13 text-muted-foreground'>
          {t('purchasingQuotes.compare.waiting', {
            suppliers: data.waiting.map((one) => one?.name ?? '').join(', '),
          })}
        </p>
      ) : null}
      {!data.quotations.length ? (
        <p className='text-13 text-muted-foreground'>
          {t('purchasingQuotes.compare.empty')}
        </p>
      ) : (
        <>
          <div className='overflow-x-auto rounded-lg border border-border max-md:hidden'>
            <table className='w-full min-w-max border-collapse text-sm'>
              <thead>
                <tr className='divide-x border-b bg-muted/50 align-middle text-13 text-muted-foreground'>
                  <th
                    scope='col'
                    className='w-56 px-3 py-2.5 text-left font-normal'
                  >
                    {data.priced
                      ? t('purchasingQuotes.compare.priceHead')
                      : t('purchasingScreens.item')}
                  </th>
                  {data.quotations.map((quotation) => (
                    <th
                      key={quotation.id}
                      scope='col'
                      className='min-w-52 px-3 py-2.5 text-left font-normal'
                    >
                      <SupplierHead quotation={quotation} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.requestItemId} className='divide-x border-b'>
                    <th
                      scope='row'
                      className='max-w-64 px-3 py-2 text-left align-middle font-medium'
                    >
                      <span className='block break-words'>
                        {row.item?.name}
                      </span>
                      <Needed row={row} />
                    </th>
                    {row.cells.map((cell) => (
                      <td key={cell.quotationId} className='h-px p-0'>
                        <Choice
                          cell={cell}
                          row={row}
                          label={supplierOf(cell.quotationId)}
                          onPick={pick}
                          priced={data.priced}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {data.priced ? (
                  <tr className='divide-x bg-muted/50 font-semibold'>
                    <th scope='row' className='px-3 py-2.5 text-left'>
                      {t('purchasingQuotes.compare.singleRow')}
                    </th>
                    {data.quotations.map((quotation) => {
                      const one = singleOf(quotation.id);
                      return (
                        <td
                          key={quotation.id}
                          className='px-3 py-2.5 text-right tabular-nums'
                        >
                          {one?.missing.length ? (
                            <span className='mr-2 font-normal text-muted-foreground'>
                              {t('purchasingQuotes.compare.missing', {
                                items: one.missing.join(', '),
                              })}
                            </span>
                          ) : null}
                          {number(one?.total)}
                        </td>
                      );
                    })}
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <div className='grid gap-3 md:hidden'>
            {rows.map((row) => (
              <section
                key={row.requestItemId}
                className='rounded-lg border border-border p-3'
              >
                <p className='flex items-start justify-between gap-3 text-sm'>
                  <span className='min-w-0 font-semibold break-words'>
                    {row.item?.name}
                  </span>
                  <span className='shrink-0 text-right'>
                    <Needed row={row} />
                  </span>
                </p>
                <div className='mt-1 divide-y text-13'>
                  {row.cells.map((cell) => (
                    <Choice
                      key={cell.quotationId}
                      compact
                      cell={cell}
                      row={row}
                      label={supplierOf(cell.quotationId)}
                      expiredOn={expiredOn(cell.quotationId)}
                      onPick={pick}
                      priced={data.priced}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
      {data.priced
        ? data.footnotes.map((note) => (
            <p
              key={note.quotationNumber}
              className='text-13 text-muted-foreground tabular-nums'
            >
              {t('purchasingQuotes.compare.rate', {
                currency: note.currency,
                rate: money(note.conversionRate),
                date: dayText(note.date ?? ''),
                number: note.quotationNumber,
              })}
            </p>
          ))
        : null}
      {action.shown && action.reason !== 'noPermission' ? (
        <div
          data-slot='comparison-dock'
          className='sticky bottom-0 z-10 flex flex-wrap items-center gap-x-8 gap-y-2 border-t bg-background py-3 text-sm'
        >
          {data.priced && action.reason !== 'nothingLeft' ? (
            <>
              {data.chosen.bySupplier.map((one) => (
                <span
                  key={one.supplier?.id}
                  className='flex items-baseline gap-2 max-sm:w-full max-sm:justify-between'
                >
                  <span className='text-muted-foreground'>
                    {one.supplier?.name}
                  </span>
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      stale && 'opacity-50',
                    )}
                  >
                    {number(one.total)}
                  </span>
                </span>
              ))}
              <span className='flex items-baseline gap-2 max-sm:w-full max-sm:justify-between'>
                <span className='text-muted-foreground'>
                  {t('purchasingQuotes.compare.total')}
                </span>
                <span
                  data-slot='comparison-total'
                  className={cn(
                    'text-base font-semibold tabular-nums',
                    stale && 'opacity-50',
                  )}
                >
                  {money(data.chosen.total, data.currency)}
                </span>
              </span>
            </>
          ) : null}
          <span className='ml-auto flex flex-wrap items-center justify-end gap-3 max-sm:w-full'>
            {action.reason ? (
              <span className='text-13 text-muted-foreground'>
                {t(`purchasingQuotes.compare.locks.${action.reason}`)}
              </span>
            ) : null}
            <Button
              type='button'
              className='max-sm:w-full pointer-coarse:h-11'
              disabled={!action.enabled || working || stale}
              onClick={() =>
                action.needsWarehouse ? setAskingWarehouse(true) : order()
              }
            >
              <ShoppingBasket data-icon='inline-start' />
              {count
                ? t('purchasingQuotes.compare.makeOrders', { count })
                : t('purchasingQuotes.quotation.makeOrder')}
            </Button>
          </span>
        </div>
      ) : null}
      {askingWarehouse ? (
        <WarehouseDialog
          onClose={() => setAskingWarehouse(false)}
          onPick={(warehouse) => {
            setAskingWarehouse(false);
            order(warehouse);
          }}
        />
      ) : null}
    </PageContainer>
  );
}

/** "So sánh báo giá" of one request: a page of its own over the list of requests. */
export default function ComparisonPage(): ReactElement {
  const { id = '' } = useParams();
  return (
    <RouteChildPage>
      <Comparison key={id} id={id} />
    </RouteChildPage>
  );
}
