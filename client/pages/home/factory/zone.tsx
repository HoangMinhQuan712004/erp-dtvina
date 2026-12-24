import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRightIcon,
  Building2Icon,
  ClipboardListIcon,
  FactoryIcon,
  FileTextIcon,
  HandCoinsIcon,
  PackageCheckIcon,
  PackageOpenIcon,
  ReceiptTextIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  TruckIcon,
  Undo2Icon,
  WalletIcon,
  WarehouseIcon,
  WrenchIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import type { openState } from '#lib/subsystem';

import { FOOT } from './panel.js';
import { ROW } from './row-text.js';
import { WorkLine } from './rows.js';
import type { AssetsBoard, ModuleBoard, WorkRow, ZoneKey } from './model.js';

/** What `<module>/home/board` answers: the boards of the modules, and the cards of Tài sản, which have their own shape. */
interface ZoneBoard {
  readonly total?: number;
  readonly late?: number;
  readonly steps?: ModuleBoard['steps'];
  readonly open: string;
  readonly drafts?: number;
  readonly movements?: number;
  readonly rows: readonly unknown[];
}

const ZONE_ICON: Record<ZoneKey, LucideIcon> = {
  purchasing: ShoppingBasketIcon,
  sales: ShoppingCartIcon,
  stock: WarehouseIcon,
  manufacturing: FactoryIcon,
  assets: Building2Icon,
};

const STEP_ICON: Record<string, LucideIcon> = {
  deliver: TruckIcon,
  deliveries: TruckIcon,
  orders: ClipboardListIcon,
  requests: ClipboardListIcon,
  stockLevel: ClipboardListIcon,
  count: ClipboardListIcon,
  receive: PackageCheckIcon,
  receipts: PackageCheckIcon,
  finished: PackageCheckIcon,
  issue: PackageOpenIcon,
  leftover: PackageOpenIcon,
  customerReturn: Undo2Icon,
  supplierReturn: Undo2Icon,
  returns: Undo2Icon,
  transfer: ArrowLeftRightIcon,
  collect: HandCoinsIcon,
  deposits: HandCoinsIcon,
  refunds: HandCoinsIcon,
  pay: WalletIcon,
  prepaid: WalletIcon,
  invoices: ReceiptTextIcon,
  quotations: FileTextIcon,
  jobCards: WrenchIcon,
  boms: FileTextIcon,
  short: ClipboardListIcon,
  sales: ShoppingCartIcon,
  drafts: FileTextIcon,
  movements: ArrowLeftRightIcon,
};

const ROWS_SHOWN = 4;

interface Kind {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly late: number;
}

/**
 * What the panel says once an area is pressed (mau-trang-chu/tr5-2-bam-kho.png): its name and how much waits, the kinds of
 * work it has with how many each and how many are late, then a few rows of the kind picked, and the way in to the module.
 * It reads the module's own board (`<module>/home/board?step=`), so every figure is the one the module's overview shows.
 */
export function ZonePanel({
  zone,
  name,
  step,
  currency,
  enter,
  entries,
  bare,
  onStep,
  onClose,
}: {
  readonly zone: ZoneKey;
  readonly name: string;
  readonly step: string | null;
  readonly currency: string;
  /** Where the foot goes, its words, and the subsystem it is opened from. */
  readonly enter:
    | {
        readonly to: string;
        readonly state: ReturnType<typeof openState>;
        /** The one entry of the module the person has, when it has no other: the foot names it. */
        readonly only?: string;
      }
    | undefined;
  /** What the person may open in the module (its menu entries), for a module with no work to count. */
  readonly entries: readonly { readonly to: string; readonly title: string }[];
  /** The module answers no board to this person (nothing it counts is theirs): the panel lists the entries. */
  readonly bare: boolean;
  readonly onStep: (step: string) => void;
  /** Left out when the person has only this area: there is nothing to close to. */
  readonly onClose?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: ZoneBoard }>(
    `${zone}/home/board${step ? `?step=${encodeURIComponent(step)}` : ''}`,
    { keepPreviousData: true, active: !bare },
  );
  const board = read.data?.data;
  const Icon = ZONE_ICON[zone];
  const assets = zone === 'assets';
  const total = board
    ? assets
      ? (board.drafts ?? 0) + (board.movements ?? 0)
      : (board.total ?? 0)
    : undefined;
  const lateTotal = board && !assets ? (board.late ?? 0) : 0;

  const kinds: readonly Kind[] = useMemo(() => {
    if (!board) return [];
    if (assets)
      return (['drafts', 'movements'] as const).flatMap((key) =>
        board[key] === undefined
          ? []
          : [
              {
                key,
                name: t(`homeFactory.zone.assets.${key}`),
                count: board[key] ?? 0,
                late: 0,
              },
            ],
      );
    return (board.steps ?? [])
      .filter((one) => one.count > 0 || one.key === board.open)
      .map((one) => ({
        key: one.key,
        name: t(`homeBoard.${zone}.${one.key}.name`, { defaultValue: one.key }),
        count: one.count,
        late: one.late,
      }));
  }, [board, assets, zone, t]);

  const open = board?.open ?? '';
  const heading =
    open === 'late'
      ? t('homeBoard.lateAll')
      : assets
        ? t(`homeFactory.zone.assets.${open}`, { defaultValue: '' })
        : t(`homeBoard.${zone}.${open}.title`, { defaultValue: '' });

  const rows: readonly WorkRow[] = useMemo(() => {
    if (!board) return [];
    if (!assets)
      return (board.rows as WorkRow[])
        .map((row) => ({ ...row, module: zone }))
        .slice(0, ROWS_SHOWN);
    return (board.rows as AssetsBoard['rows'])
      .slice(0, ROWS_SHOWN)
      .map((row) => ({
        module: 'assets',
        step: open,
        id: row.id,
        number: row.number,
        date: row.date,
        late: 0,
        party: row.holder,
        item: null,
        qty: null,
        uom: null,
        to: `/fixed-assets/${open === 'drafts' ? 'assets' : 'asset-movements'}/${encodeURIComponent(row.id)}`,
        action: null,
        name: row.name,
        place: row.place,
      }));
  }, [board, assets, zone, open]);

  return (
    <>
      <header className='flex shrink-0 items-center gap-2.5 px-3 pt-3 pb-2 max-lg:px-4 max-lg:pt-4'>
        <span
          aria-hidden
          className='grid size-[32px] shrink-0 place-items-center rounded-[9px] bg-primary text-primary-foreground max-lg:size-[38px]'
        >
          <Icon className='size-5' />
        </span>
        <div className='min-w-0 flex-1'>
          <h2 className='truncate text-15 leading-5 font-bold'>{name}</h2>
          <p className='text-12 leading-4 text-muted-foreground'>
            {bare ? (
              t('homeFactory.zone.entriesHint')
            ) : total === undefined ? (
              <Skeleton className='mt-1 h-3.5 w-24' />
            ) : lateTotal > 0 ? (
              t('homeFactory.zone.summary', { total, late: lateTotal })
            ) : (
              t('homeFactory.zone.summaryNone', { total })
            )}
          </p>
        </div>
        {onClose ? (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('homeFactory.zone.close')}
            onClick={onClose}
            className='size-8.5 shrink-0 pointer-coarse:size-11'
          >
            <XIcon aria-hidden />
          </Button>
        ) : null}
      </header>
      {bare ? (
        <nav
          aria-label={t('homeFactory.zone.entriesLabel', { name })}
          className='flex min-h-0 flex-1 flex-col overflow-y-auto border-t'
        >
          {entries.map((entry) => (
            <Link
              key={entry.to}
              to={entry.to}
              className={cn(
                ROW,
                'h-10 border-t border-border/60 first:border-t-0 max-lg:h-12',
              )}
            >
              <span className='min-w-0 flex-1 truncate text-13 font-semibold max-lg:text-15'>
                {entry.title}
              </span>
            </Link>
          ))}
        </nav>
      ) : read.error && !board ? (
        <p className='px-6 py-8 text-center text-sm text-muted-foreground'>
          {t('homeFactory.zone.loadError')}
        </p>
      ) : !board ? (
        <div className='space-y-3 p-4'>
          {[0, 1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className='h-9 w-full' />
          ))}
        </div>
      ) : (
        <>
          <nav
            aria-label={t('homeFactory.zone.kinds', { name })}
            className='shrink-0 border-b px-1.5 pb-1.5'
          >
            {kinds.map((kind) => {
              const KindIcon = STEP_ICON[kind.key] ?? ClipboardListIcon;
              const chosen = kind.key === open;
              return (
                <button
                  key={kind.key}
                  type='button'
                  aria-pressed={chosen}
                  onClick={() => onStep(kind.key)}
                  className={cn(
                    'flex h-7.75 w-full items-center gap-2.25 rounded-[7px] px-2 text-left text-13 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:h-10 max-lg:text-15 pointer-coarse:h-11',
                    chosen
                      ? 'bg-accent font-semibold text-accent-foreground'
                      : 'text-foreground/80 hover:bg-hover',
                  )}
                >
                  <KindIcon
                    aria-hidden
                    className='size-4 shrink-0 max-lg:size-5'
                  />
                  <span className='min-w-0 flex-1 truncate font-medium'>
                    {kind.name}
                  </span>
                  {kind.late ? (
                    <em className='text-12 font-semibold text-destructive not-italic max-lg:text-14'>
                      {t('homeFactory.zone.late', { count: kind.late })}
                    </em>
                  ) : null}
                  <b className='min-w-5.5 text-right text-13 tabular-nums max-lg:text-15'>
                    {kind.count}
                  </b>
                </button>
              );
            })}
          </nav>
          <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
            {heading ? (
              <h3 className='px-3 pt-2.5 pb-1 text-13 font-semibold max-lg:px-4 max-lg:text-15'>
                {heading}
              </h3>
            ) : null}
            {rows.length === 0 ? (
              <p className='px-6 py-5 text-center text-13 text-muted-foreground'>
                {t('homeFactory.zone.noRows')}
              </p>
            ) : (
              rows.map((row) => (
                <div
                  key={`${row.step}:${row.id}`}
                  className='border-t border-border/60 first:border-t-0'
                >
                  {assets ? (
                    <AssetLine row={row as WorkRow & AssetExtra} />
                  ) : (
                    <WorkLine
                      row={row}
                      currency={currency}
                      right={row.late > 0 ? undefined : shortDay(row.date)}
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
      {enter ? (
        <Link to={enter.to} state={enter.state} className={FOOT}>
          {enter.only
            ? t('homeFactory.zone.enterOne', { name: enter.only })
            : t('homeFactory.zone.enter', { name })}
        </Link>
      ) : null}
    </>
  );
}

interface AssetExtra {
  readonly name: string;
  readonly place: string | null;
}

/** `dd/mm`, the day a piece of work is due or was written, where it is not late. */
const shortDay = (day: string | null): string | undefined =>
  day ? dayText(day).slice(0, 5) : undefined;

function AssetLine({
  row,
}: {
  readonly row: WorkRow & AssetExtra;
}): ReactElement {
  const sub = [row.place, row.party].filter(Boolean).join(', ') || row.number;
  return (
    <Link to={row.to} className={ROW}>
      <span
        aria-hidden
        className='grid size-[32px] shrink-0 place-items-center rounded-[9px] bg-muted text-muted-foreground max-lg:size-[38px]'
      >
        <Building2Icon className='size-4 max-lg:size-5' />
      </span>
      <span className='flex min-w-0 flex-1 flex-col'>
        <span
          title={row.name || row.number}
          className='truncate text-13 leading-4.5 font-semibold max-lg:text-15 max-lg:leading-5'
        >
          {row.name || row.number}
        </span>
        <span
          title={sub}
          className='truncate text-12 leading-4 text-muted-foreground max-lg:text-14 max-lg:leading-5'
        >
          {sub}
        </span>
      </span>
      <span className='shrink-0 text-13 font-semibold text-muted-foreground tabular-nums max-lg:text-14'>
        {shortDay(row.date)}
      </span>
    </Link>
  );
}
