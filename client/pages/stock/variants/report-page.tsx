import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Download, Layers } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';


import { useCatalogRows } from '../catalog-rows.js';
import { useStockBreadcrumb, figure, useStockExport } from '../reports/model.js';
import { useVariantReport, type VariantReportRow } from './use-variant-grid.js';

/**
 * Chi tiết biến thể (docs/design/kho-ui-k57.md, mục 6; mock bien-the.html `?s=bao-cao`): the templates with their variants as a tree,
 * one column for each attribute, the stock, what left in the last 30 days and how many days the stock lasts at that rate. A template's
 * row folds its variants. The server narrows by template, item group and warehouse (`templates`, `itemGroups`, `warehouses`); this page
 * searches the names it was given.
 */
interface Line {
  readonly id: string;
  readonly depth: 0 | 1;
  readonly row: VariantReportRow;
  readonly hasChildren: boolean;
  readonly open: boolean;
}

export function ItemVariantReportPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  useStockBreadcrumb('k57.variants.report.title');
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  // The three filters of the server (mock bien-the.html "bao-cao"): the template, the item group and the warehouse; "" is every one.
  const [template, setTemplate] = useState('');
  const [group, setGroup] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const groups = useCatalogRows('itemGroup');
  const warehouses = useCatalogRows('warehouse');
  const everything = useVariantReport('');
  const query = new URLSearchParams({
    ...(template ? { templates: template } : {}),
    ...(group ? { itemGroups: group } : {}),
    ...(warehouse ? { warehouses: warehouse } : {}),
  }).toString();
  const report = useVariantReport(query);
  // "Xuất Excel": the same filters, written in the background (import-export.md); the dialog follows the task.
  const exporter = useStockExport(
    'variants',
    {
      ...(template ? { templates: template } : {}),
      ...(group ? { itemGroups: group } : {}),
      ...(warehouse ? { warehouses: warehouse } : {}),
    },
    t('k57.variants.report.title'),
  );
  const data = report.data?.data;
  const templates = (everything.data?.data.rows ?? []).filter(
    (row) => row.parent === null,
  );
  // Few templates, few attributes: each one its own column. Many templates would spread the table over every attribute any of them
  // has, so the attributes then share one column and read "250 g, Mịn" (the mock shows one template).
  const attributes = useMemo(
    () =>
      (data?.attributes ?? []).filter((attribute) =>
        (data?.rows ?? []).some((row) => row.attributes[attribute.id]),
      ),
    [data],
  );
  const separate = template !== '' && attributes.length <= 4;
  const lines = useMemo<Line[]>(() => {
    const out: Line[] = [];
    const needle = search.trim().toLocaleLowerCase();
    const rows = data?.rows ?? [];
    const children = new Map<string, VariantReportRow[]>();
    for (const row of rows)
      if (row.parent) {
        const list = children.get(row.parent) ?? [];
        list.push(row);
        children.set(row.parent, list);
      }
    for (const row of rows) {
      if (row.parent) continue;
      const kids = children.get(row.id) ?? [];
      const match = (one: VariantReportRow): boolean =>
        !needle ||
        `${one.name} ${one.code ?? ''}`.toLocaleLowerCase().includes(needle);
      const shownKids = kids.filter(match);
      if (!match(row) && shownKids.length === 0) continue;
      const open = !closed.has(row.id);
      out.push({
        id: row.id,
        depth: 0,
        row,
        hasChildren: kids.length > 0,
        open,
      });
      if (open)
        for (const kid of match(row) ? kids : shownKids)
          out.push({
            id: kid.id,
            depth: 1,
            row: kid,
            hasChildren: false,
            open: false,
          });
    }
    return out;
  }, [data?.rows, search, closed]);

  // Without the item's group "Giá và chi phí" the report has no average-cost column.
  const priced = data?.priced !== false;
  const columns = useMemo<ColumnDef<Line>[]>(() => {
    const head = (key: string): string => t(`k57.variants.report.${key}`);
    const unit = (line: Line): string => line.row.stockUomName ?? '';
    const all: ColumnDef<Line>[] = [
      {
        id: 'name',
        accessorFn: (line) => line.row.name,
        header: head('name'),
        meta: { label: head('name'), fitWidth: 240, minWidth: 200, wrap: true },
        cell: ({ row }) => (
          <Link
            to={`/stock/items/${row.original.row.id}`}
            className='flex min-w-0 flex-col justify-center break-words whitespace-normal pointer-coarse:min-h-11'
          >
            <span
              className={
                row.original.depth === 0
                  ? 'font-medium hover:underline'
                  : 'hover:underline'
              }
            >
              {row.original.row.name}
            </span>
            <span className='text-xs text-muted-foreground'>
              {row.original.row.code}
            </span>
          </Link>
        ),
      },
      ...(separate ? attributes : []).map(
        (attribute): ColumnDef<Line> => ({
          id: `attribute-${attribute.id}`,
          accessorFn: (line) => line.row.attributes[attribute.id] ?? '',
          header: attribute.name,
          meta: {
            label: attribute.name,
            fitWidth: 110,
            minWidth: 80,
          },
          cell: ({ row }) => row.original.row.attributes[attribute.id] ?? '',
        }),
      ),
      ...(separate
        ? []
        : [
            {
              id: 'attributes',
              accessorFn: (line: Line) =>
                attributes
                  .map((attribute) => line.row.attributes[attribute.id])
                  .filter(Boolean)
                  .join(', '),
              header: head('attributes'),
              meta: {
                label: head('attributes'),
                fitWidth: 160,
                minWidth: 120,
                wrap: true,
              },
              cell: ({ row }: { row: { original: Line } }) => (
                <span className='break-words whitespace-normal text-muted-foreground'>
                  {attributes
                    .map((attribute) => row.original.row.attributes[attribute.id])
                    .filter(Boolean)
                    .join(', ')}
                </span>
              ),
            } satisfies ColumnDef<Line>,
          ]),
      {
        id: 'stock',
        accessorFn: (line) => line.row.stockQty,
        header: head('stock'),
        meta: { label: head('stock'), align: 'end', fitWidth: 130, minWidth: 100 },
        cell: ({ row }) => (
          <span className='block text-right tabular-nums'>
            {figure(row.original.row.stockQty, language, 3)}{' '}
            <span className='text-muted-foreground'>{unit(row.original)}</span>
          </span>
        ),
      },
      {
        id: 'issued',
        accessorFn: (line) => line.row.issuedQty,
        header: head('issued'),
        meta: { label: head('issued'), align: 'end', fitWidth: 130, minWidth: 100 },
        cell: ({ row }) => (
          <span className='block text-right tabular-nums'>
            {figure(row.original.row.issuedQty, language, 3)}
          </span>
        ),
      },
      {
        id: 'avgRate',
        accessorFn: (line) => line.row.avgRate ?? -1,
        header: head('avgRate'),
        meta: { label: head('avgRate'), align: 'end', fitWidth: 140, minWidth: 110 },
        cell: ({ row }) => (
          <span className='block text-right tabular-nums'>
            {row.original.row.avgRate === null
              ? ''
              : figure(row.original.row.avgRate, language, 0)}
          </span>
        ),
      },
      {
        id: 'cover',
        accessorFn: (line) => line.row.coverDays ?? -1,
        header: head('cover'),
        meta: { label: head('cover'), align: 'end', fitWidth: 120, minWidth: 90 },
        cell: ({ row }) => (
          <span className='block text-right tabular-nums'>
            {row.original.row.coverDays === null
              ? t('k57.variants.report.noMovement')
              : t('k57.variants.report.days', {
                  count: Math.round(row.original.row.coverDays),
                })}
          </span>
        ),
      },
    ];
    return all.filter((column) => priced || column.id !== 'avgRate');
  }, [t, language, attributes, separate, priced]);

  return (
    <PageContainer data-slot='stock-item-variant-report'>
      <PageHeader
        title={t('k57.variants.report.title')}
        icon={Layers}
        tone='teal'
        compact
        actions={
          exporter.can ? (
            <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => void exporter.start()}
          >
            <Download aria-hidden />
            {t('k57.variants.report.export')}
          </Button>
          ) : null
        }
      />
      <div
        data-slot='variant-report-filters'
        className='flex flex-wrap items-end gap-3'
      >
        <FilterSelect
          label={t('k57.variants.report.template')}
          all={t('k57.variants.report.allTemplates')}
          value={template}
          onChange={setTemplate}
          options={templates.map((row) => ({ id: row.id, name: row.name }))}
          wide
        />
        <FilterSelect
          label={t('k57.variants.report.group')}
          all={t('k57.variants.report.allGroups')}
          value={group}
          onChange={setGroup}
          options={groups.rows.map((row) => ({
            id: row.id,
            name: typeof row.name === 'string' ? row.name : '',
          }))}
        />
        <FilterSelect
          label={t('k57.variants.report.warehouse')}
          all={t('k57.variants.report.allWarehouses')}
          value={warehouse}
          onChange={setWarehouse}
          options={warehouses.rows.map((row) => ({
            id: row.id,
            name: typeof row.name === 'string' ? row.name : '',
          }))}
        />
      </div>
      <Input
        type='search'
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        aria-label={t('k57.variants.report.search')}
        placeholder={t('k57.variants.report.search')}
        className='w-full sm:w-72'
      />
      {report.loading && !data ? null : lines.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('k57.variants.report.empty')}
        </p>
      ) : (
        <DataTable
          tableId='stock.reports.itemVariants'
          columns={columns}
          data={lines}
          showSelectedCount={false}
          getRowId={(line) => line.id}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          cardsBelow='xl'
          tree={{
            column: 'name',
            label: t('k57.variants.report.title'),
            row: (line) => ({
              depth: line.depth,
              hasChildren: line.hasChildren,
              open: line.open,
              label: line.row.name,
            }),
            onToggle: (line) =>
              setClosed((current) => {
                const next = new Set(current);
                if (next.has(line.id)) next.delete(line.id);
                else next.add(line.id);
                return next;
              }),
          }}
        />
      )}
      <p className='text-xs text-muted-foreground'>
        {t(priced ? 'k57.variants.report.footnote' : 'k57.variants.report.footnoteNoPrice')}
      </p>
      {exporter.dialog}
    </PageContainer>
  );
}

export default ItemVariantReportPage;

const ALL = '__all__';

/** One filter of the report: a list that starts on "every …". */
function FilterSelect({
  label,
  all,
  value,
  onChange,
  options,
  wide,
}: {
  readonly label: string;
  readonly all: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly { readonly id: string; readonly name: string }[];
  readonly wide?: boolean;
}): ReactElement {
  return (
    <label className='flex min-w-0 flex-col gap-1.5 text-13 text-muted-foreground'>
      {label}
      <Select
        value={value || ALL}
        onValueChange={(next) => onChange(!next || next === ALL ? '' : next)}
        items={[
          { value: ALL, label: all },
          ...options.map((option) => ({ value: option.id, label: option.name })),
        ]}
      >
        <SelectTrigger
          aria-label={label}
          className={`h-9 pointer-coarse:h-11 ${wide ? 'w-72' : 'w-52'} max-w-full`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{all}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
