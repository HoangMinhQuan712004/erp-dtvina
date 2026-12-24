import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row as TableRow,
} from '@tanstack/react-table';
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Warehouse,
  X,
} from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { Input } from '#components/ui/input';
import { Toggle } from '#components/ui/toggle';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { DatePicker } from '#components/date-picker';

import {
  ReportCard,
  ReportFrame,
  ReportPicker,
  ReportState,
} from './report-bar.js';
import { figure, today, useReportParams, useStockReport } from './model.js';

/**
 * Tồn kho (docs/design/kho-ui.md, mục 4; mock ton-kho-item, ton-kho-kho): what stands in the warehouses on a day, as a tree of an item and
 * the warehouses it lies in, or of a warehouse and its items. A row of the second level opens the stock book of that item in that
 * warehouse. The minimum levels are K5 and not drawn here.
 */
interface Leaf {
  readonly warehouse?: string;
  readonly warehouseName?: string | null;
  readonly itemCode?: string;
  readonly itemNumber?: string | null;
  readonly name?: string | null;
  readonly uomName?: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly provisional: boolean;
}

interface Node extends Leaf {
  readonly key: string;
  readonly groupName: string | null;
  readonly children: readonly Leaf[];
}

interface Balance {
  readonly view: 'item' | 'warehouse';
  readonly asOf: string;
  readonly today: boolean;
  /** The viewer lacks the cost group: the server sends no money. */
  readonly withheld?: boolean;
  readonly nodes: readonly Node[];
  readonly total: number;
  readonly strip: {
    readonly value: number;
    readonly items: number;
    readonly pairs: number;
    readonly warehouses: number;
    readonly provisionalItems: number;
    readonly provisionalMonth: string | null;
  };
}

interface Line {
  readonly id: string;
  readonly depth: 0 | 1;
  readonly name: string;
  readonly uom: string;
  readonly group: string;
  readonly qty: number;
  readonly value: number;
  readonly rate: number | null;
  readonly provisional: boolean;
  readonly hasChildren: boolean;
  readonly count: number;
  readonly open: boolean;
  /** The pair a second-level row stands for. */
  readonly pair?: { readonly item: string; readonly warehouse: string };
}

const SIZES = [25, 50, 100] as const;

export function StockBalancePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const language = i18n.language;
  const defaults = useMemo(
    () => ({
      asOf: today(),
      warehouse: '',
      group: '',
      view: 'item',
      tile: '',
      zero: '',
      search: '',
      page: '1',
      size: '50',
    }),
    [],
  );
  const { params, set } = useReportParams(defaults);
  const size = Number(params.size) || 50;
  const page = Math.max(1, Number(params.page) || 1);
  const view = params.view === 'warehouse' ? 'warehouse' : 'item';
  const report = useStockReport<Balance>('balance', {
    asOf: params.asOf,
    warehouse: params.warehouse,
    group: params.group,
    view,
    tile: params.tile,
    search: params.search,
    zero: params.zero,
    offset: String((page - 1) * size),
    limit: String(size),
  });
  const data = report.data;
  // Without the cost group the server leaves the money keys out: no column, no tile, no total.
  const money = !data?.withheld;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const lines = useMemo<Line[]>(() => {
    const out: Line[] = [];
    for (const node of data?.nodes ?? []) {
      const isOpen = open.has(node.key);
      out.push({
        id: node.key,
        depth: 0,
        name: node.name ?? node.itemNumber ?? node.itemCode ?? '',
        uom: node.uomName ?? '',
        group: node.groupName ?? '',
        qty: node.qty,
        value: node.value,
        rate: view === 'item' ? node.rate : null,
        provisional: node.provisional,
        hasChildren: node.children.length > 0,
        count: node.children.length,
        open: isOpen,
      });
      if (!isOpen) continue;
      for (const child of node.children) {
        const leaf: Leaf = child;
        const item = view === 'item' ? node.key : (leaf.itemCode ?? '');
        const warehouse = view === 'item' ? (leaf.warehouse ?? '') : node.key;
        out.push({
          id: `${node.key}/${view === 'item' ? warehouse : item}`,
          depth: 1,
          name:
            view === 'item'
              ? (leaf.warehouseName ?? '')
              : (leaf.name ?? leaf.itemNumber ?? leaf.itemCode ?? ''),
          uom: leaf.uomName ?? node.uomName ?? '',
          group: '',
          qty: leaf.qty,
          value: leaf.value,
          rate: leaf.rate,
          provisional: leaf.provisional,
          hasChildren: false,
          count: 0,
          open: false,
          pair: { item, warehouse },
        });
      }
    }
    return out;
  }, [data?.nodes, open, view]);

  const toggle = useCallback(
    (key: string) =>
      setOpen((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
    [],
  );

  const openLedger = (pair: {
    readonly item: string;
    readonly warehouse: string;
  }) => {
    const search = new URLSearchParams({
      item: pair.item,
      warehouse: pair.warehouse,
      from: `${params.asOf.slice(0, 4)}-01-01`,
      to: params.asOf,
    });
    void navigate(`/stock/ledger?${search.toString()}`);
  };

  const columns = useMemo<ColumnDef<Line>[]>(() => {
    const head = (key: string): string => t(`stockReports.balance.${key}`);
    // The unit stands in its own column beside the figure.
    const unitCell = (_line: Line, number: number): ReactElement => (
      <span className='block text-right tabular-nums'>
        {figure(number, language, 6)}
      </span>
    );
    const all: ColumnDef<Line>[] = [
      {
        id: 'name',
        accessorFn: (line) => line.name,
        header: head('name'),
        meta: { label: head('name'), fitWidth: 320, minWidth: 220, wrap: true },
        cell: ({ row }) => {
          const line = row.original;
          return (
            <span className='flex min-w-0 items-center gap-2 break-words whitespace-normal'>
              {line.depth === 1 && view === 'item' ? (
                <Warehouse
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              ) : null}
              <span className={line.depth === 0 ? 'font-medium' : undefined}>
                {line.name}
              </span>
              {line.depth === 0 && line.count > 0 ? (
                <span className='shrink-0 text-xs font-normal text-muted-foreground'>
                  {t(
                    view === 'item'
                      ? 'stockReports.balance.warehouseCount'
                      : 'stockReports.balance.itemCount',
                    { count: line.count },
                  )}
                </span>
              ) : null}
              {line.pair ? (
                <span className='ml-auto shrink-0 pl-3 text-sm font-normal text-primary opacity-0 pointer-coarse:opacity-100 [tr:hover_&]:opacity-100'>
                  {head('openLedger')}
                  <ChevronRight
                    aria-hidden
                    className='ml-0.5 inline size-3.5'
                  />
                </span>
              ) : null}
            </span>
          );
        },
      },
      ...(view === 'item'
        ? [
            {
              id: 'group',
              accessorFn: (line: Line) => line.group,
              header: head('group'),
              meta: {
                label: head('group'),
                fitWidth: 160,
                minWidth: 120,
                wrap: true,
              },
              cell: ({ row }: { row: { original: Line } }) =>
                row.original.group,
            } as ColumnDef<Line>,
          ]
        : []),
      {
        id: 'qty',
        accessorFn: (line) => line.qty,
        header: head('qty'),
        meta: {
          label: head('qty'),
          align: 'end',
          fitWidth: 130,
          minWidth: 100,
        },
        cell: ({ row }) =>
          view === 'warehouse' && row.original.depth === 0
            ? null
            : unitCell(row.original, row.original.qty),
      },
      {
        id: 'uom',
        accessorFn: (line) => line.uom,
        header: head('uom'),
        meta: { label: head('uom'), fitWidth: 80, minWidth: 64 },
        cell: ({ row }) =>
          view === 'warehouse' && row.original.depth === 0
            ? null
            : row.original.uom,
      },
      {
        id: 'value',
        accessorFn: (line) => line.value,
        header: head('value'),
        meta: {
          label: head('value'),
          align: 'end',
          fitWidth: 130,
          minWidth: 100,
        },
        cell: ({ row }) => (
          <span className='block text-right tabular-nums'>
            {figure(row.original.value, language)}
          </span>
        ),
      },
      {
        id: 'rate',
        accessorFn: (line) => line.rate ?? 0,
        header: head('rate'),
        meta: {
          label: head('rate'),
          align: 'end',
          fitWidth: 140,
          minWidth: 110,
        },
        cell: ({ row }) =>
          row.original.rate === null ? null : (
            <span className='block text-right tabular-nums'>
              {figure(row.original.rate, language)}
              {row.original.provisional ? (
                <span
                  className='ml-1.5 text-xs text-(--status-warning)'
                  title={t('stockReports.common.provisionalHint')}
                >
                  {t('stockReports.common.provisional')}
                </span>
              ) : null}
            </span>
          ),
      },
    ];
    return money
      ? all
      : all.filter((column) => column.id !== 'value' && column.id !== 'rate');
  }, [t, language, view, money]);

  const renderCard = useCallback(
    (tableRow: TableRow<Line>) => {
      const line = tableRow.original;
      return (
        <div className={line.depth === 1 ? 'ml-4' : undefined}>
          <ReportCard
            slot='stock-balance-row'
            title={
              <>
                {line.name}
                {line.provisional ? (
                  <span className='ml-2 text-xs text-(--status-warning)'>
                    {t('stockReports.common.provisional')}
                  </span>
                ) : null}
              </>
            }
            aside={line.uom}
            note={line.group || undefined}
            fields={[
              {
                label: t('stockReports.balance.qty'),
                value: figure(line.qty, language, 6),
              },
              ...(money
                ? [
                    {
                      label: t('stockReports.balance.value'),
                      value: figure(line.value, language),
                    },
                  ]
                : []),
              ...(money && line.rate !== null
                ? [
                    {
                      label: t('stockReports.balance.rate'),
                      value: figure(line.rate, language),
                    },
                  ]
                : []),
            ]}
          />
          {line.hasChildren ? (
            <button
              type='button'
              className='mt-1 inline-flex min-h-8 min-w-8 items-center justify-center text-sm text-primary pointer-coarse:min-h-11 pointer-coarse:min-w-11'
              aria-expanded={line.open}
              aria-label={line.name}
              onClick={() => toggle(line.id)}
            >
              {line.open ? (
                <ChevronDown aria-hidden />
              ) : (
                <ChevronRight aria-hidden />
              )}
            </button>
          ) : null}
          {line.pair ? (
            <button
              type='button'
              className='mt-1 inline-flex min-h-8 items-center text-sm text-primary pointer-coarse:min-h-11'
              onClick={() => openLedger(line.pair!)}
            >
              {t('stockReports.balance.openLedger')}
            </button>
          ) : null}
        </div>
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `openLedger` reads `params.asOf` and `navigate`
    [t, language, toggle, params.asOf, money],
  );

  const paginationState: PaginationState = {
    pageIndex: page - 1,
    pageSize: size,
  };
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== size) set({ size: String(next.pageSize) });
      else set({ page: String(next.pageIndex + 1) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- built from `page` and `size`
    [page, size, set],
  );

  const monthName = data?.strip.provisionalMonth
    ? String(Number(data.strip.provisionalMonth.slice(5, 7)))
    : '';
  const strip = data ? (
    <div
      data-slot='stock-balance-strip'
      className={cn(
        'grid grid-cols-2 divide-x divide-y rounded-lg border bg-card lg:divide-y-0',
        money ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
      )}
    >
      {money ? (
        <StripCell label={t('stockReports.balance.tileValue')}>
          <span className='text-base font-semibold'>
            {figure(data.strip.value, language)}{' '}
            {t('stockReports.common.currency')}
          </span>
        </StripCell>
      ) : null}
      <StripCell
        label={t('stockReports.balance.tileItems')}
        onPress={() => set({ view: 'item', tile: '' })}
      >
        <span className='text-base font-semibold'>
          {figure(data.strip.items, language)}
        </span>
        <span className='text-sm text-muted-foreground'>
          {t('stockReports.balance.inWarehouses', {
            count: data.strip.warehouses,
          })}
        </span>
      </StripCell>
      <StripCell
        label={t('stockReports.balance.tilePairs')}
        pressed={view === 'warehouse'}
        onPress={() => set({ view: 'warehouse', tile: '' })}
      >
        <span className='text-base font-semibold'>
          {figure(data.strip.warehouses, language)}
        </span>
      </StripCell>
      <StripCell
        label={
          monthName
            ? t('stockReports.balance.tileProvisionalMonth', {
                month: monthName,
              })
            : t('stockReports.balance.tileProvisional')
        }
        pressed={params.tile === 'provisional'}
        onPress={() =>
          set({ tile: params.tile === 'provisional' ? '' : 'provisional' })
        }
      >
        <span
          className={cn(
            'text-base font-semibold',
            data.strip.provisionalItems > 0 && 'text-(--status-warning)',
          )}
        >
          {t('stockReports.balance.itemsCount', {
            count: data.strip.provisionalItems,
          })}
        </span>
      </StripCell>
    </div>
  ) : null;

  const filtered = params.tile !== '' || params.search !== '';
  const lastPage = data
    ? (page - 1) * size + data.nodes.length >= data.total
    : false;
  const bottom = useMemo<DataTableLine[]>(() => {
    if (!data || filtered || !lastPage) return [];
    return [
      {
        key: 'total',
        tone: 'grand',
        label: t(
          view === 'item'
            ? 'stockReports.balance.totalItems'
            : 'stockReports.balance.totalWarehouses',
          {
            count: view === 'item' ? data.strip.items : data.strip.warehouses,
          },
        ),
        cells: money ? { value: figure(data.strip.value, language) } : {},
        data: { line: 'total' },
      },
    ];
  }, [data, filtered, lastPage, t, view, language, money]);

  return (
    <ReportFrame
      title={t('stockReports.balance.title')}
      icon={Boxes}
      reportKey='balance'
      params={params}
      saved={false}
      menu={false}
      moreCount={(params.search ? 1 : 0) + (params.tile ? 1 : 0)}
      more={
        <div className='flex flex-col gap-3'>
          <Input
            type='search'
            aria-label={t('stockReports.balance.search')}
            placeholder={t('stockReports.balance.search')}
            defaultValue={params.search}
            onChange={(event) => set({ search: event.target.value })}
          />
          <label className='flex items-center justify-between gap-3 text-sm'>
            {t('stockReports.balance.onlyLow')}
            <Switch
              checked={params.tile === 'low'}
              onCheckedChange={(on) => set({ tile: on ? 'low' : '' })}
            />
          </label>
          <label className='flex items-center justify-between gap-3 text-sm'>
            {t('stockReports.balance.onlyProvisional')}
            <Switch
              checked={params.tile === 'provisional'}
              onCheckedChange={(on) => set({ tile: on ? 'provisional' : '' })}
            />
          </label>
        </div>
      }
      inline={
        <>
          {params.tile === 'low' ? (
            <Toggle
              variant='outline'
              pressed
              onPressedChange={() => set({ tile: '' })}
              className='pointer-coarse:min-h-11'
              data-slot='stock-balance-low'
            >
              {t('stockReports.balance.onlyLow')}
              <X aria-hidden />
            </Toggle>
          ) : null}
          <Toggle
            variant='outline'
            pressed={params.zero === '1'}
            onPressedChange={(on) => set({ zero: on ? '1' : '' })}
            aria-label={t('stockReports.balance.includeZero')}
            data-slot='stock-balance-zero'
            className='pointer-coarse:min-h-11'
          >
            <EyeOff aria-hidden />
            {t('stockReports.balance.includeZero')}
          </Toggle>
        </>
      }
      strip={strip}
      below={
        <Tabs
          value={view}
          onValueChange={(next) => set({ view: String(next), tile: '' })}
        >
          <TabsList variant='line'>
            <TabsTrigger value='item'>
              {t('stockReports.balance.tabItem')}
            </TabsTrigger>
            <TabsTrigger value='warehouse'>
              {t('stockReports.balance.tabWarehouse')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      }
      filters={
        <>
          <DatePicker
            className='w-full sm:w-52'
            label={t('stockReports.common.asOf')}
            prefix={t('stockReports.common.asOf')}
            clearable={false}
            value={params.asOf}
            onChange={(asOf) => set({ asOf: asOf || today() })}
          />
          <ReportPicker
            kind='warehouse'
            value={params.warehouse}
            onChange={(warehouse) => set({ warehouse })}
          />
          <ReportPicker
            kind='group'
            value={params.group}
            onChange={(group) => set({ group })}
          />
        </>
      }
    >
      <ReportState
        loading={report.loading && !data}
        error={report.error}
        retry={report.retry}
      >
        {data ? (
          <>
            {data.nodes.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('stockReports.common.emptyFiltered')}
              </p>
            ) : (
              <DataTable
                tableId={`stock.reports.balance.${view}`}
                columns={columns}
                data={lines}
                manualPagination
                numberedPages
                rowCount={data.total}
                paginationState={paginationState}
                onPaginationChange={onPaginationChange}
                pageSizeOptions={SIZES}
                showSelectedCount={false}
                getRowId={(line) => line.id}
                getColumnLabel={(column) =>
                  column.columnDef.meta?.label ?? column.id
                }
                actionsColumnId={null}
                bottomLines={bottom}
                renderCard={renderCard}
                cardsBelow='xl'
                tree={{
                  column: 'name',
                  label: t('stockReports.balance.title'),
                  row: (line) => ({
                    depth: line.depth,
                    hasChildren: line.hasChildren,
                    open: line.open,
                    label: line.name,
                  }),
                  onToggle: (line) => toggle(line.id),
                }}
                rowClickable={(row) => row.original.pair !== undefined}
                onRowClick={(row) => {
                  if (row.original.pair) openLedger(row.original.pair);
                }}
              />
            )}
          </>
        ) : null}
      </ReportState>
    </ReportFrame>
  );
}

function StripCell({
  label,
  pressed,
  onPress,
  children,
}: {
  readonly label: string;
  readonly pressed?: boolean;
  readonly onPress?: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const body = (
    <>
      <span className='text-xs text-muted-foreground'>{label}</span>
      <span className='flex flex-wrap items-baseline gap-x-2 tabular-nums'>
        {children}
      </span>
    </>
  );
  if (!onPress)
    return <div className='flex flex-col gap-0.5 px-4 py-3'>{body}</div>;
  return (
    <button
      type='button'
      aria-pressed={pressed}
      onClick={onPress}
      className={cn(
        'flex flex-col items-start gap-0.5 px-4 py-3 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted/60 pointer-coarse:min-h-11',
        pressed && 'bg-muted/40',
      )}
    >
      {body}
    </button>
  );
}

export default StockBalancePage;
