import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';

import {
  DocField,
  DocLines,
  useOpenRowControl,
  type DocDetail,
  type DocLineColumn,
} from '#components/document-form';
import type { CatalogRefs, DocumentTypeDescription } from '#components/document-list';
import { useLatest } from '#hooks/use-latest';

import { formatAmount, type CatalogDraft, type LineDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { NumberCell } from '../invoices/number-cell.js';
import { DocControl } from '../payments/doc-control.js';

/**
 * K57d: the stock material a repair or a capitalization takes from a warehouse (asset_repair `stock_items`,
 * asset_capitalization `stock_items`). One table for both screens: the item, the warehouse, the quantity, the unit in its own
 * column (owner 2026-12-20), the issue rate and the value the stock ledger gave. What else a line holds (the expense account of a
 * repair, the cost centre, the lot and the serial numbers) is the line's detail (line-details.md): a sub-line when read, the popup
 * when edited, the sheet on a phone. The table is a `DocLines`, so column settings, column resizing and the column lines stay.
 */
export const STOCK_LINE = 'stockItems';

type Row = LineDraft & { readonly id: string };

export type StockLinesKind = 'repair' | 'capitalization';

const NAMES: Record<StockLinesKind, { qty: string; amount: string; docType: string }> = {
  repair: { qty: 'consumedQuantity', amount: 'totalValue', docType: 'assetRepair' },
  capitalization: { qty: 'stockQty', amount: 'amount', docType: 'assetCapitalization' },
};

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

interface ItemFact {
  readonly name: string;
  readonly uom: string;
  /** The item's own rate: the estimate of a row the ledger has not priced yet. */
  readonly rate: number;
}

export function StockLines({
  kind,
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  editing,
  invoiceCost = 0,
}: {
  readonly kind: StockLinesKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly editing: boolean;
  /** A repair: what its purchase invoices cost, for the totals line under the table. */
  readonly invoiceCost?: number;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const names = NAMES[kind];
  const rows = useMemo(() => draft.lines[STOCK_LINE] ?? [], [draft.lines]);
  const latest = useLatest(draft);
  const openRow = useOpenRowControl();
  const uoms = useCatalogRows('uom');
  const warehouses = useCatalogRows('warehouse');
  const language = i18n.language;
  const money = (value: unknown): string => formatAmount(textOf(value) || '0', language);

  const fields = useMemo(
    () => description.lines.find((line) => line.key === STOCK_LINE)?.fields ?? [],
    [description],
  );
  const field = (name: string) => fields.find((item) => item.name === name);

  // The name and the unit of each item the rows name: one read of the item per item, never written into the draft.
  const [facts, setFacts] = useState<Readonly<Record<string, ItemFact>>>({});
  const asked = useRef(new Set<string>());
  const codes = [...new Set(rows.map((row) => row.values.itemCode ?? '').filter(Boolean))];
  useEffect(() => {
    for (const code of codes) {
      if (asked.current.has(code)) continue;
      asked.current.add(code);
      void api
        .request<{ data: Record<string, unknown> }>({
          path: `documents/item/records/${encodeURIComponent(code)}`,
        })
        .then(
          ({ data }) =>
            setFacts((held) => ({
              ...held,
              [code]: {
                name: textOf(data.name ?? data.itemName),
                uom: textOf(data.uom),
                rate: Number(data.valuationRate) || 0,
              },
            })),
          () => asked.current.delete(code),
        );
    }
  }, [api, codes.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps -- `codes` is rebuilt every render; its text is the dependency

  const setRows = (next: readonly LineDraft[]): void => {
    const current = latest();
    onChange?.({ ...current, lines: { ...current.lines, [STOCK_LINE]: next } });
  };
  const patch = (key: string, values: Readonly<Record<string, string>>): void =>
    setRows(
      (latest().lines[STOCK_LINE] ?? []).map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...values } } : row,
      ),
    );

  const nameOf = (row: LineDraft): string =>
    refs?.item?.[row.values.itemCode ?? '']?.name ||
    facts[row.values.itemCode ?? '']?.name ||
    row.values.itemName ||
    '';
  const unitOf = (row: LineDraft): string =>
    uoms.name(row.values.stockUom || facts[row.values.itemCode ?? '']?.uom);

  const rowErrors = useMemo(() => {
    const found: Record<string, string> = {};
    rows.forEach((row, index) => {
      const prefix = `lines.${STOCK_LINE}.${index}.`;
      const first = Object.entries(problems).find(([path]) => path.startsWith(prefix));
      if (first) found[row.key] = first[1];
    });
    return found;
  }, [rows, problems]);

  const columns: readonly DocLineColumn[] = [
    {
      key: 'itemCode',
      header: t('accounting.assetStockLines.item'),
      role: 'name',
      width: 'minmax(12rem,1.7fr)',
      keepFloor: true,
    },
    {
      key: 'warehouse',
      header: t('accounting.assetStockLines.warehouse'),
      role: 'text',
      width: 'minmax(8rem,1fr)',
    },
    {
      key: names.qty,
      header: t('accounting.assetStockLines.qty'),
      role: 'quantity',
      width: '4.5rem',
      required: true,
    },
    // The unit has its own column next to the quantity (owner 2026-12-20; record-layout 22b).
    {
      key: 'uom',
      header: t('accounting.assetStockLines.uom'),
      role: 'text',
      width: '4rem',
    },
    {
      key: 'valuationRate',
      header: t('accounting.assetStockLines.rate'),
      role: 'rate',
      width: '5rem',
      wrapHeader: true,
    },
    {
      key: names.amount,
      header: t('accounting.assetStockLines.amount'),
      role: 'amount',
      width: '5.5rem',
      wrapHeader: true,
    },
  ];

  /** The rate of a row: the ledger's once it priced the row, else the item's own rate as an estimate (a draft). */
  const rateOf = (row: LineDraft): number =>
    Number(row.values.valuationRate) || facts[row.values.itemCode ?? '']?.rate || 0;
  const estimated = (row: LineDraft): boolean =>
    !Number(row.values.valuationRate) && rateOf(row) > 0;
  const valueOf = (row: LineDraft): number =>
    Number(row.values[names.amount]) ||
    Math.round(Number(row.values[names.qty] || 0) * rateOf(row));
  const shown = (row: Row, key: string): string => {
    if (key === 'valuationRate') return rateOf(row) ? money(rateOf(row)) : '';
    return valueOf(row) ? money(valueOf(row)) : '';
  };

  const pickItem = (row: Row, id: string): void => {
    patch(row.key, { itemCode: id, ...(kind === 'capitalization' ? { stockUom: '' } : {}) });
  };

  const invalid = (index: number, name: string): boolean =>
    Boolean(problems[`lines.${STOCK_LINE}.${index}.${name}`]);

  const renderCell = (row: Row, column: DocLineColumn, index: number): ReactNode => {
    const id = fieldId(idPrefix, `${STOCK_LINE}-${index}-${column.key}`);
    switch (column.key) {
      case 'itemCode': {
        const item = field('itemCode');
        if (!editing || !item)
          return <span className='break-words'>{nameOf(row)}</span>;
        return (
          <DocControl
            docType={names.docType}
            field={item}
            line={STOCK_LINE}
            id={id}
            label={t(item.title)}
            value={row.values.itemCode ?? ''}
            onChange={(next) => pickItem(row, next)}
            head={draft.values}
            refs={refs}
            invalid={invalid(index, 'itemCode')}
            clearable={false}
            clamp={1}
            bare
            placeholder={t('accounting.assetStockLines.pickItem')}
          />
        );
      }
      case 'warehouse': {
        const item = field('warehouse');
        if (!editing || !item)
          return (
            <span className='break-words'>
              {warehouses.name(row.values.warehouse)}
            </span>
          );
        return (
          <DocControl
            docType={names.docType}
            field={item}
            line={STOCK_LINE}
            id={id}
            label={t(item.title)}
            value={row.values.warehouse ?? ''}
            onChange={(next) => patch(row.key, { warehouse: next })}
            head={draft.values}
            refs={refs}
            invalid={invalid(index, 'warehouse')}
            clearable={false}
            clamp={1}
            bare
          />
        );
      }
      case 'uom':
        return <span className='text-muted-foreground'>{unitOf(row)}</span>;
      case 'valuationRate':
      case 'totalValue':
      case 'amount':
        // The server works the rate and the value out when it saves (the stock ledger's, at the voucher's day): never typed.
        return (
          <span className='whitespace-nowrap tabular-nums'>
            {shown(row, column.key)}
          </span>
        );
      default:
        return editing ? (
          <NumberCell
            id={id}
            value={row.values[names.qty] ?? ''}
            onChange={(next) => patch(row.key, { [names.qty]: next })}
            unit='number'
            label={column.header}
            invalid={invalid(index, names.qty)}
            className='pointer-coarse:h-11'
          />
        ) : (
          <span className='whitespace-nowrap tabular-nums'>{money(row.values[names.qty])}</span>
        );
    }
  };

  /** One line's other facts. Read: texts (the sub-line). Edited: the inputs, in the popup. */
  const accountName = (id: string | undefined): string => {
    const found = refs?.account?.[id ?? ''];
    return found ? [found.number, found.name].filter(Boolean).join(' ') : '';
  };
  const centreName = (id: string | undefined): string =>
    textOf(refs?.costCenter?.[id ?? '']?.name);

  const detailInput = (
    row: Row,
    index: number,
    name: string,
    label: string,
    wide = false,
  ): DocDetail | null => {
    const item = field(name);
    if (!item) return null;
    const id = fieldId(idPrefix, `${STOCK_LINE}-${index}-${name}-detail`);
    return {
      key: name,
      label,
      kind: 'edit',
      group: t('accounting.assetStockLines.group'),
      wide,
      node: (
        <DocField label={label} htmlFor={id}>
          <DocControl
            docType={names.docType}
            field={item}
            line={STOCK_LINE}
            id={id}
            label={label}
            value={row.values[name] ?? ''}
            onChange={(next) => patch(row.key, { [name]: next })}
            head={draft.values}
            refs={refs}
            invalid={invalid(index, name)}
          />
        </DocField>
      ),
    };
  };

  const details = (row: Row, index: number): readonly DocDetail[] => {
    if (editing) {
      return [
        kind === 'repair'
          ? detailInput(row, index, 'expenseAccount', t('accounting.assetStockLines.account'))
          : null,
        detailInput(row, index, 'costCenter', t('accounting.assetStockLines.costCenter')),
        detailInput(row, index, 'batchNo', t('accounting.assetStockLines.batch')),
        detailInput(row, index, 'serialNo', t('accounting.assetStockLines.serial'), true),
      ].filter((item): item is DocDetail => item !== null);
    }
    return [
      {
        key: 'expenseAccount',
        label: t('accounting.assetStockLines.account'),
        kind: 'info',
        value: accountName(row.values.expenseAccount),
      },
      {
        key: 'costCenter',
        label: t('accounting.assetStockLines.costCenter'),
        kind: 'info',
        value: centreName(row.values.costCenter),
      },
      {
        key: 'batchNo',
        label: t('accounting.assetStockLines.batch'),
        kind: 'info',
        value: row.values.batchNo,
      },
      {
        key: 'serialNo',
        label: t('accounting.assetStockLines.serial'),
        kind: 'info',
        value: row.values.serialNo,
      },
    ];
  };

  const total = rows.reduce((sum, row) => sum + valueOf(row), 0);
  const anyEstimate = rows.some(estimated);

  if (!rows.length && !editing) return null;

  const title = t(
    kind === 'repair'
      ? 'accounting.assetStockLines.repairTitle'
      : 'accounting.assetStockLines.capitalizationTitle',
  );

  return (
    <section className='grid min-w-0 gap-2' data-slot='asset-stock-lines'>
      <h3 className='text-sm font-semibold'>{title}</h3>
      <DocLines<Row>
        mode={editing ? 'edit' : 'view'}
        tableId={`${names.docType}.${STOCK_LINE}`}
        rows={rows.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        addLabel={t('accounting.assetStockLines.add')}
        onAdd={
          editing
            ? () =>
                setRows([
                  ...rows,
                  { key: `new-${Date.now()}-${rows.length}`, values: {} },
                ])
            : undefined
        }
        onRemove={
          editing ? (row) => setRows(rows.filter((item) => item.key !== row.id)) : undefined
        }
        rowErrors={rowErrors}
        rowLabel={(_row, index) => t('accounting.assetStockLines.row', { index: index + 1 })}
        rowTitle={(row) => nameOf(row)}
        renderCell={(row, column, index) => renderCell(row, column, index)}
        renderDetails={(row, index) => details(row, index)}
        openControl={openRow}
        // A phone card that is read: the name with the amount, then the warehouse and "2 cái × 120.000" as two pieces (no dot between them).
        // Being edited, a card has no main figure at the end of the name's row (a control-high box there wraps on a phone): the value stands in the bottom bar.
        cardMain={
          editing
            ? undefined
            : (row) => (
                <span className='whitespace-nowrap tabular-nums'>
                  {money(row.values[names.amount])}
                </span>
              )
        }
        cardBody={
          editing
            ? undefined
            : (row) => (
                <span className='flex flex-wrap gap-x-4 gap-y-0.5 text-13 text-muted-foreground'>
                  <span>{warehouses.name(row.values.warehouse)}</span>
                  <span className='tabular-nums'>
                    {money(row.values[names.qty])} {unitOf(row)}{' '}
                    {t('accounting.assetStockLines.times')} {money(row.values.valuationRate)}
                  </span>
                </span>
              )
        }
        cellDeps={[t, language, refs, editing, problems, facts, uoms.rows, warehouses.rows]}
        footer={(column) =>
          column.key === 'itemCode' ? (
            <span className='font-medium'>{t('accounting.assetStockLines.total')}</span>
          ) : column.key === names.amount && total ? (
            <span className='font-semibold tabular-nums'>{money(total)}</span>
          ) : null
        }
      />
      {total ? (
        <div
          data-slot='asset-stock-totals'
          className='flex flex-wrap justify-end gap-x-6 gap-y-1 text-13 text-muted-foreground'
        >
          <span>
            {t('accounting.assetStockLines.stockTotal')}{' '}
            <b className='font-semibold text-foreground tabular-nums'>{money(total)}</b>
          </span>
          {kind === 'repair' ? (
            <>
              <span>
                {t('accounting.assetStockLines.invoiceTotal')}{' '}
                <b className='font-semibold text-foreground tabular-nums'>{money(invoiceCost)}</b>
              </span>
              <span>
                {t('accounting.assetStockLines.repairTotal')}{' '}
                <b className='font-semibold text-foreground tabular-nums'>
                  {money(total + invoiceCost)}
                </b>
              </span>
            </>
          ) : null}
        </div>
      ) : null}
      {editing || anyEstimate ? (
        <p className='text-12 text-muted-foreground'>
          {t('accounting.assetStockLines.rateHint')}
        </p>
      ) : null}
    </section>
  );
}
