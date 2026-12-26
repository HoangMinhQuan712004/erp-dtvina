import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { cn } from 'cn';
import { Warehouse } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import { useMoneyUnit } from '../../../hooks/use-money-unit.js';
import { numberText } from '../../stock/data.js';
import { Layers, Rates } from '../../stock/item-stock-tab.js';
import { useVoucherPath } from '../../stock/reports/model.js';
import { VariantSiblings } from '../../stock/variants/siblings.js';

import type { Overview, OverviewMovement, OverviewWarehouse } from './data.js';
import { STOCK_STATE_TONE, stockState } from './stock-state.js';

/** Cards shown before "Xem tất cả". */
const FIRST = 6;

/** A voucher as a link, where it has a screen of its own. */
function Voucher({
  type,
  no,
  number,
  kind,
}: {
  readonly type: string;
  readonly no: string;
  readonly number: string | null;
  /** The type of entry of a stock voucher ("Xuất dùng"), as the company named it. */
  readonly kind?: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const pathOf = useVoucherPath();
  const path = pathOf(type, no);
  return (
    <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
      {path ? (
        <Link
          to={path}
          className='font-semibold text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:py-3.5'
        >
          {number ?? no}
        </Link>
      ) : (
        <span className='font-semibold'>{number ?? no}</span>
      )}
      <span className='text-muted-foreground'>
        {kind || t(`itemView.voucher.${type}`, { defaultValue: '' })}
      </span>
    </span>
  );
}

function WarehouseCard({
  row,
  unit,
  priced,
}: {
  readonly row: OverviewWarehouse;
  readonly unit: string;
  readonly priced: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const money = useMoneyUnit();
  const say = (value: number) => numberText(value, i18n.language, 3);
  const watched = row.level !== null && row.max !== null && row.max > 0;
  const state = stockState(row);
  const short = state !== 'enough';
  const named = (words: string, number: string | null): string =>
    number ? `${words} (${number})` : words;
  // What is coming, asked for or only written stands beside the state and changes it in nothing.
  const beside = [
    row.incoming > 0
      ? {
          key: 'incoming',
          words: named(
            t('itemView.incoming', { qty: say(row.incoming), unit }),
            row.incomingNumber,
          ),
        }
      : undefined,
    row.asked > 0
      ? {
          key: 'asked',
          words: named(
            t('itemView.asked', { qty: say(row.asked), unit }),
            row.askedNumber,
          ),
        }
      : undefined,
    row.draft > 0
      ? {
          key: 'draft',
          words: named(
            t('itemView.draft', { qty: say(row.draft), unit }),
            row.draftNumber,
          ),
          tone: 'text-(--status-warning)',
        }
      : undefined,
  ].filter((part) => part !== undefined);
  const share = (value: number) =>
    `${Math.max(0, Math.min(1, value / (row.max || 1))) * 100}%`;
  return (
    <article
      data-slot='warehouse-card'
      data-state={watched ? (short ? 'short' : 'enough') : undefined}
      className='grid min-w-0 content-start gap-2.5 rounded-[14px] border bg-card px-[17px] pt-[15px] pb-[17px] text-[14px]'
    >
      <header className='flex flex-wrap items-baseline justify-between gap-2'>
        <h3 className='flex min-w-0 items-center gap-2.5 text-[15px] font-semibold'>
          <Warehouse
            aria-hidden
            className='size-4 shrink-0 text-tone-teal-foreground'
          />
          {row.warehouseName}
        </h3>
        <span className='tabular-nums'>
          <b className='text-20'>{say(row.qty)}</b>{' '}
          <span className='text-13 text-muted-foreground'>{unit}</span>
        </span>
      </header>
      {watched ? (
        <div className='grid gap-1'>
          <div className='relative mt-1 h-[9px] rounded-full bg-muted'>
            <span
              className={cn(
                'absolute inset-y-0 left-0 rounded-full',
                state === 'out'
                  ? 'bg-destructive'
                  : state === 'low'
                    ? 'bg-(--status-warning)'
                    : 'bg-tone-green',
              )}
              style={{ width: share(row.qty) }}
            />
            <span
              className='absolute -inset-y-1 w-0.5 bg-foreground'
              style={{ left: share(row.level ?? 0) }}
            />
          </div>
          {/* The minimum is named under its tick, held clear of both ends. */}
          <div className='relative flex justify-end text-12 whitespace-nowrap text-muted-foreground tabular-nums'>
            <span
              className='absolute -translate-x-1/2'
              style={{
                left: `clamp(3rem, ${share(row.level ?? 0)}, calc(100% - 10rem))`,
              }}
            >
              {t('itemView.min', { qty: say(row.level ?? 0) })}
            </span>
            <span>{t('itemView.max', { qty: say(row.max ?? 0) })}</span>
          </div>
        </div>
      ) : null}
      <footer className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-2 text-13'>
        <span className='flex flex-wrap items-baseline gap-x-3'>
          {watched ? (
            <b className={STOCK_STATE_TONE[state]}>{t(`itemView.${state}`)}</b>
          ) : null}
          {beside.map((part, index) => (
            <span
              key={part.key}
              className={part.tone ?? 'text-muted-foreground'}
            >
              {part.words}
              {index < beside.length - 1 ? ',' : ''}
            </span>
          ))}
          {row.expiring > 0 ? (
            <span className='text-muted-foreground'>
              {t('itemView.expiring', { count: row.expiring })}
            </span>
          ) : null}
        </span>
        {priced && row.qty !== 0 ? (
          <span className='text-muted-foreground tabular-nums'>
            {t('itemView.cardValue', {
              value: numberText(row.value, i18n.language, 0),
              money,
            })}
          </span>
        ) : null}
      </footer>
    </article>
  );
}

function Heading({
  title,
  note,
}: {
  readonly title: string;
  readonly note: ReactNode;
}): ReactElement {
  return (
    <h2 className='flex flex-wrap items-baseline gap-3 text-[16px]! font-bold!'>
      {title}
      <span className='text-13 font-normal text-muted-foreground'>{note}</span>
    </h2>
  );
}

function Recent({
  rows,
  unit,
}: {
  readonly rows: readonly OverviewMovement[];
  readonly unit: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const columns = useMemo<ColumnDef<OverviewMovement>[]>(() => {
    const say = (value: number) => numberText(value, i18n.language, 3);
    const number = (
      id: 'in' | 'out' | 'after',
      value: (row: OverviewMovement) => number | undefined,
      tone: string,
    ): ColumnDef<OverviewMovement> => ({
      id,
      header: t(`itemView.recent.${id}`),
      meta: { label: t(`itemView.recent.${id}`), align: 'end', minWidth: 64 },
      cell: ({ row }) => {
        const shown = value(row.original);
        return shown === undefined ? null : (
          <span className={cn('font-semibold tabular-nums', tone)}>
            {say(shown)}
          </span>
        );
      },
    });
    return [
      {
        id: 'date',
        header: t('itemView.recent.date'),
        meta: { label: t('itemView.recent.date'), minWidth: 100 },
        cell: ({ row }) =>
          row.original.date ? dayText(row.original.date) : null,
      },
      {
        id: 'voucher',
        header: t('itemView.recent.voucher'),
        meta: { label: t('itemView.recent.voucher'), minWidth: 150 },
        cell: ({ row }) => (
          <Voucher
            type={row.original.voucherType}
            no={row.original.voucherNo}
            number={row.original.voucherNumber}
            kind={row.original.voucherKind}
          />
        ),
      },
      {
        id: 'warehouse',
        header: t('itemView.recent.warehouse'),
        meta: { label: t('itemView.recent.warehouse'), minWidth: 130 },
        cell: ({ row }) => (
          <span className='break-words whitespace-normal'>
            {row.original.warehouseName}
          </span>
        ),
      },
      number(
        'in',
        (row) => (row.qty > 0 ? row.qty : undefined),
        'text-tone-green-foreground!',
      ),
      number(
        'out',
        (row) => (row.qty < 0 ? -row.qty : undefined),
        'text-tone-orange-foreground!',
      ),
      number('after', (row) => row.after, ''),
      {
        id: 'unit',
        header: t('itemView.recent.unit'),
        meta: { label: t('itemView.recent.unit'), minWidth: 56 },
        cell: () => unit,
      },
    ];
  }, [i18n.language, t, unit]);
  return (
    <DataTable
      className='text-[14px] [&_td]:h-[50px] [&_[data-slot=table-cell]]:text-[14px]! [&_[data-slot=table-cell]_*]:text-[14px]! [&_[data-slot=table-head]]:h-[40px]! [&_[data-slot=data-table-filler]]:h-[40px]!'
      tableId='stock.item.recent'
      tableLabel={t('itemView.recent.title')}
      columns={columns}
      data={rows}
      pagination={false}
      getRowId={(row) => row.id}
      renderCard={({ original }) => (
        <div className='grid gap-1 text-sm'>
          <div className='flex justify-between gap-3'>
            <Voucher
              type={original.voucherType}
              no={original.voucherNo}
              number={original.voucherNumber}
              kind={original.voucherKind}
            />
            <b
              className={cn(
                'tabular-nums',
                original.qty > 0
                  ? 'text-tone-green-foreground'
                  : 'text-tone-orange-foreground',
              )}
            >
              {original.qty > 0 ? '+' : ''}
              {numberText(original.qty, i18n.language, 3)} {unit}
            </b>
          </div>
          <div className='flex justify-between gap-3 text-13 text-muted-foreground'>
            <span>
              {original.date ? dayText(original.date) : ''}{' '}
              {original.warehouseName}
            </span>
            <span className='tabular-nums'>
              {t('itemView.recent.left', {
                qty: numberText(original.after, i18n.language, 3),
                unit,
              })}
            </span>
          </div>
        </div>
      )}
    />
  );
}

/** "Tổng quan": the warehouses, the latest movements, and what the valuation method of the item adds. */
export function ItemOverviewTab({
  id,
  overview,
  parentId,
  editable,
  after,
}: {
  readonly id: string;
  readonly overview: Overview;
  readonly parentId: string;
  readonly editable: boolean;
  /** Where the column beside the tabs has no room to stand: its key fields close the tab. */
  readonly after?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const { panel, warehouses, recent } = overview;
  const priced = panel.priced !== false;
  const unit = panel.uomName ?? '';
  const method = panel.effectiveMethod;
  return (
    <div
      data-slot='item-overview'
      className='@container/overview grid gap-7 @min-[36rem]/overview:pt-1'
    >
      <section className='grid gap-3'>
        <Heading
          title={t('itemView.warehouses')}
          note={t('itemView.warehouseCount', { count: warehouses.length })}
        />
        {warehouses.length ? (
          <div className='grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr))]'>
            {(all ? warehouses : warehouses.slice(0, FIRST)).map((row) => (
              <WarehouseCard
                key={row.warehouse}
                row={row}
                unit={unit}
                priced={priced}
              />
            ))}
          </div>
        ) : (
          <EmptyState icon={Warehouse} tone='teal' title={t('itemView.none')} />
        )}
        {!all && warehouses.length > FIRST ? (
          <Button
            variant='ghost'
            className='justify-self-start text-primary pointer-coarse:min-h-11'
            onClick={() => setAll(true)}
          >
            {t('itemView.showAll', { count: warehouses.length })}
          </Button>
        ) : null}
      </section>
      <VariantSiblings id={id} parentId={parentId} />
      <section className='grid min-w-0 gap-3'>
        <Heading
          title={t('itemView.recent.title')}
          note={
            recent.length
              ? t('itemView.recent.count', { count: recent.length })
              : null
          }
        />
        {recent.length ? (
          <Recent rows={recent} unit={unit} />
        ) : (
          <p className='rounded-xl border border-dashed p-4 text-13 text-muted-foreground'>
            {t('itemView.recent.empty')}
          </p>
        )}
      </section>
      {priced && method === 'FIFO' ? <Layers panel={panel} id={id} /> : null}
      {priced && method === 'Book Rate' ? (
        <Rates panel={panel} id={id} kind='book' canEdit={editable} />
      ) : null}
      {priced && method === 'Standard Cost' ? (
        <Rates panel={panel} id={id} kind='standard' canEdit={editable} />
      ) : null}
      {after}
    </div>
  );
}
