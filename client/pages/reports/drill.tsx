/**
 * The documents behind a figure, in a drawer, as the same kind of table. Its total is the figure that was clicked: the
 * rows come from the very facts the figure was added up from (stock in and out ask the server for one item's movements).
 */
import { useState, type ReactElement } from 'react';

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#components/ui/sheet';
import { Spinner } from '#components/ui/spinner';
import { buildListPath, useListData } from '../../hooks/use-list-data.js';

import type { LinkTo } from './words.js';
import { num, qtySum, sum, sumKnown, type Column, type ColumnFilter, type Fact, type Formats, type Line, type ReportData } from './model.js';
import type { TabSpec, TFunction } from './specs.js';
import { ReportTable } from './table.js';
import { buildView, type ViewState } from './view.js';

export interface DrillRequest {
  readonly column: Column;
  readonly line: Line;
}

export interface DrillProps {
  readonly request: DrillRequest;
  readonly tab: string;
  readonly data: ReportData;
  /** What the page asked the server for, so the server drill reads the same period and warehouse. */
  readonly query: Readonly<Record<string, string | undefined>>;
  readonly group: string;
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly linkTo: LinkTo;
  readonly language: string;
  readonly onClose: () => void;
}

const col = (id: string, kind: Column['kind'], extra: Partial<Column> = {}): Column => ({
  id,
  title: `reportsUi.col.${id}`,
  kind,
  ...extra,
});
const str = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

const numberColumn = (t: TFunction): Column =>
  col('number', 'doc', {
    title: 'reportsUi.col.voucher',
    width: 132,
    pinned: true,
    text: (l) => (l.v.number ? str(l.v.number) : t('reportsUi.openingBalance')),
    link: (l) => (l.first.doc && !l.first.closed && l.v.number ? { type: str(l.first.docType), id: str(l.first.doc) } : undefined),
  });

interface Shape {
  readonly facts: readonly Fact[];
  readonly columns: Column[];
  readonly figures: (facts: readonly Fact[]) => Record<string, number | string | null>;
  readonly leaf?: (fact: Fact) => string;
}

/** The rows, columns and sums of the drawer for one tab and one clicked column. */
function shapeOf(props: DrillProps, served: ReportData | undefined): Shape {
  const { tab, request, data, t } = props;
  const { column, line } = request;
  const money = data.can.money;
  const base = (facts: readonly Fact[]) => {
    const first = facts[0];
    const same = (field: string) => (facts.every((fact) => fact[field] === first[field]) ? (first[field] as string | null) : null);
    return {
      number: same('number'),
      date: same('date'),
      customerName: same('customerName'),
      supplierName: same('supplierName'),
      name: same('name'),
      uom: same('uom'),
    };
  };
  const head = [numberColumn(t), col('date', 'date')];
  const item = col('name', 'name', {
    title: 'reportsUi.col.item',
    width: 220,
    link: (l) => (l.first.item ? { type: 'item', id: str(l.first.item) } : undefined),
  });
  const uom = col('uom', 'text', { width: 56 });
  const qty = col('qty', 'number', { total: true });
  const amount = col('amount', 'money', { total: true });

  if (tab === 'sales-profit') {
    const before = column.id === 'beforeAmount';
    const facts = line.facts.filter(
      (fact) => fact.current === !before && (column.id === 'qty' || (column.id === 'cost' || column.id === 'profit' ? fact.cost !== null : true)),
    );
    const cost = data.can.cost && !before;
    return {
      facts,
      columns: [
        ...head,
        col('customerName', 'text', { width: 150 }),
        item,
        uom,
        qty,
        ...(money ? [amount] : []),
        ...(cost ? [col('cost', 'money', { total: true }), col('profit', 'money', { total: true })] : []),
      ],
      figures: (rows) => {
        const costed = sumKnown(rows, 'costed');
        const spent = sumKnown(rows, 'cost');
        return {
          ...base(rows),
          qty: qtySum(rows, 'qty'),
          amount: sumKnown(rows, 'amount'),
          cost: spent,
          profit: costed === null || spent === null ? null : costed - spent,
        };
      },
    };
  }
  if (tab === 'sales-debt') {
    const id = column.id;
    return {
      facts: line.facts.filter((fact) => num(fact[id]) !== 0),
      columns: [...head, col('customerName', 'text', { width: 220 }), col(id, 'money', { title: column.title, total: true })],
      figures: (rows) => ({ ...base(rows), [id]: sum(rows, id) }),
    };
  }
  if (tab === 'buying-money')
    return {
      facts: line.facts,
      columns: [...head, col('supplierName', 'text', { title: 'reportsUi.col.supplier', width: 220 }), item, uom, qty, ...(money ? [amount] : [])],
      figures: (rows) => ({ ...base(rows), qty: qtySum(rows, 'qty'), amount: sumKnown(rows, 'amount') }),
    };
  if (tab === 'buying-prices')
    return {
      facts: data.rows.filter((fact) => fact.purchase === true && fact.item === line.first.item),
      columns: [
        ...head,
        col('supplierName', 'text', { title: 'reportsUi.col.supplier', width: 220 }),
        uom,
        qty,
        ...(money ? [col('price', 'money', { title: 'reportsUi.col.unitPrice' }), amount] : []),
      ],
      figures: (rows) => ({
        ...base(rows),
        qty: qtySum(rows, 'qty'),
        price: rows.length === 1 ? ((rows[0].price as number | null) ?? null) : null,
        amount: sumKnown(rows, 'amount'),
      }),
    };
  if (tab === 'mfg-output') {
    const id = column.id;
    const oneStep = line.facts.every((fact) => fact.operation === line.facts[0].operation);
    const received = id === 'received';
    const now = id !== 'beforeMade';
    const field = received ? 'received' : id === 'loss' ? 'loss' : 'made';
    const facts = line.facts.filter(
      (fact) =>
        fact.current === now &&
        fact.docType === (received ? 'manufactureEntry' : 'jobCard') &&
        (field !== 'made' || oneStep || fact.final === true) &&
        num(fact[field]) !== 0,
    );
    return {
      facts,
      columns: [
        ...head,
        item,
        uom,
        ...(received ? [] : [col('operation', 'text', { width: 160 }), col('station', 'text', { width: 180 }), col('worker', 'text', { width: 160 })]),
        col(field, 'number', { title: column.title, total: true }),
      ],
      figures: (rows) => ({
        ...base(rows),
        operation: rows.length === 1 ? (rows[0].operation as string | null) : null,
        station: rows.length === 1 ? (rows[0].station as string | null) : null,
        worker: rows.length === 1 ? (rows[0].worker as string | null) : null,
        [field]: qtySum(rows, field),
      }),
    };
  }
  if (tab === 'mfg-machine')
    return {
      facts: line.facts,
      leaf: (fact) => str(fact.doc),
      columns: [
        { ...numberColumn(t), title: 'reportsUi.col.jobCard' },
        col('date', 'date'),
        col('station', 'text', { width: 118 }),
        col('operation', 'text', { width: 110 }),
        col('worker', 'text', { width: 110 }),
        col('hours', 'number', { total: true }),
        col('standardHours', 'number', { total: true }),
        col('made', 'number', { title: 'reportsUi.col.produced', total: true }),
      ],
      figures: (rows) => ({
        ...base(rows),
        station: rows.every((r) => r.station === rows[0].station) ? str(rows[0].station) : null,
        operation: rows.every((r) => r.operation === rows[0].operation) ? str(rows[0].operation) : null,
        worker: rows.every((r) => r.worker === rows[0].worker) ? str(rows[0].worker) : null,
        hours: Math.round((sum(rows, 'minutes') / 60) * 100) / 100,
        standardHours: Math.round((sum(rows, 'standard') / 60) * 100) / 100,
        made: qtySum(rows, 'made'),
      }),
    };
  // Stock in, out and closing: the server's movements of one item, the closing figure with its opening balance on top.
  const closing = column.id.startsWith('close');
  const incoming = column.id.startsWith('in');
  const moves = (served?.rows ?? []).filter((fact) => closing || fact.incoming === incoming);
  const sign = (fact: Fact, field: string) => (closing && fact.incoming === false ? -num(fact[field]) : num(fact[field]));
  const facts: Fact[] = moves.map((fact) => ({ ...fact, qty: sign(fact, 'qty'), amount: fact.amount === null ? null : sign(fact, 'amount') }));
  if (closing && served)
    facts.unshift({
      number: null,
      date: served.span?.from ?? null,
      qty: line.v.openQty,
      amount: line.v.openValue,
      kind: null,
      party: null,
      warehouseName: null,
    });
  const served_money = served?.can.money ?? money;
  return {
    facts,
    columns: [
      ...head,
      col('kind', 'text', { width: 150, text: (l) => (l.v.kind ? t(`reportsUi.kind.${str(l.v.kind)}`, { defaultValue: str(l.v.kind) }) : '') }),
      col('party', 'text', { width: 200 }),
      col('warehouseName', 'text', { title: 'reportsUi.col.warehouse', width: 160 }),
      qty,
      ...(served_money ? [{ ...amount, title: 'reportsUi.col.value' }] : []),
    ],
    figures: (rows) => ({
      ...base(rows),
      kind: rows.length === 1 ? (rows[0].kind as string | null) : null,
      party: rows.length === 1 ? (rows[0].party as string | null) : null,
      warehouseName: rows.length === 1 ? (rows[0].warehouseName as string | null) : null,
      qty: sum(rows, 'qty'),
      amount: sumKnown(rows, 'amount'),
    }),
  };
}

export function Drill(props: DrillProps): ReactElement {
  const { request, tab, data, query, group, t, fmt, linkTo, language, onClose } = props;
  const { column, line } = request;
  const stock = tab === 'stock-summary';
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side='right' className='gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-[920px]'>
        <SheetHeader>
          <SheetTitle>
            <span>{t(column.title)}</span>
            {column.group ? <span className='ml-2 font-normal text-muted-foreground'>{column.group}</span> : null}
            <span className='block text-13 font-normal text-muted-foreground'>
              {str(line.v.name ?? line.first.name)}
              {/* One item's drawer drops the unit column: it is said here. */}
              {tab !== 'mfg-machine' && line.v.uom ? `, ${str(line.v.uom).toLocaleLowerCase()}` : ''}
            </span>
          </SheetTitle>
        </SheetHeader>
        <div className='px-4 pb-6'>
          {stock ? (
            <StockDrill
              {...{ request, tab, data, query, group, t, fmt, linkTo, language, onClose }}
              path={buildListPath('reports/stock-summary/drill', {
                ...query,
                item: str(line.first.item),
                place: group === 'warehouse' ? str(line.first.warehouse) : undefined,
              })}
            />
          ) : (
            <DrillTable {...props} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function StockDrill({ path, ...props }: DrillProps & { path: string }): ReactElement {
  const read = useListData<{ data: ReportData }>(path);
  if (read.error) return <p className='py-6 text-sm text-destructive'>{props.t('reportsUi.failed')}</p>;
  if (!read.data) return <Spinner className='mx-auto my-8' />;
  return <DrillTable {...props} served={read.data.data} />;
}

function DrillTable({ served, ...props }: DrillProps & { served?: ReportData }): ReactElement {
  const { t, fmt, linkTo, language, tab } = props;
  const shape = shapeOf(props, served);
  const [sort, setSort] = useState<ViewState['sort']>();
  const [columnFilters, setColumnFilters] = useState<Record<string, ColumnFilter>>({});
  const spec: TabSpec = {
    key: 'drill',
    path: '',
    groups: [{ id: 'none', label: 'reportsUi.group.none', key: () => '', title: () => '' }],
    figures: shape.figures,
    leaf: shape.leaf,
    columns: () => shape.columns,
    count: 'lines',
    card: { main: shape.columns.at(-1)!.id, sub: ['date', 'customerName', 'supplierName'] },
  };
  // One item all the way down: its name stands in the drawer's heading, not in every row.
  const oneItem = new Set(shape.facts.map((fact) => fact.item)).size < 2;
  // The same goes for the one station of a machine's job cards.
  const machine = tab === 'mfg-machine' && new Set(shape.facts.map((fact) => fact.station)).size < 2;
  const columns = (oneItem ? shape.columns.filter((column) => column.id !== 'name' && column.id !== 'uom') : shape.columns)
    .filter((column) => !(machine && column.id === 'station'))
    .map((column) =>
    // A name takes the room its cell has; the drawer has no other column to give it to.
    column.id === 'customerName' || column.id === 'supplierName' ? { ...column, fill: true } : column,
  );
  const view = buildView(spec, { ...props.data, rows: shape.facts }, columns, { group: 'none', search: '', filters: {}, columnFilters, sort });
  const countWords = t('reportsUi.count.lines', { count: view.count });
  return (
    <ReportTable
      tableId={null}
      view={view}
      columns={columns}
      state={{ group: 'none', search: '', filters: {}, columnFilters, sort }}
      language={language}
      t={t}
      fmt={fmt}
      linkTo={linkTo}
      card={spec.card}
      countWords={countWords}
      groupNoun='lines'
      empty={<p className='py-6 text-sm text-muted-foreground'>{t('reportsUi.noRows')}</p>}
      onSort={(id, desc) => setSort({ id, desc })}
      onColumnFilter={(id, filter) =>
        setColumnFilters((old) => {
          const next = { ...old };
          if (filter) next[id] = filter;
          else delete next[id];
          return next;
        })
      }
      onDrill={() => undefined}
    />
  );
}
