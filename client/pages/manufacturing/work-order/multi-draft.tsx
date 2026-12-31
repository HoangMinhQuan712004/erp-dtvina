/**
 * A draft or returned work order of several items: how many of each to make, one item less or one more, and what holds for
 * all of them. The server builds the materials and operations again when it is saved, and refuses an item that goes through
 * other operations than the rest.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import {
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useFeatureOff } from '#lib/features';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import type { WorkOrderFieldsProps } from './fields.js';
import { FitNote } from './fit-note.js';
import { WORK_ORDER_KEY } from './model.js';
import { partsOf, rowsOf, type Row } from './multi-model.js';

type Line = Row & { readonly id: string };

export function WorkOrderMultiDraft({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  record,
  bar,
}: WorkOrderFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const words = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.multi.${key}`, options);
  const short = (key: string): string => t(`manufacturingShort.wo.${key}`);
  const view = (key: string): string => t(`manufacturingShort.view.${key}`);
  const noStock = useFeatureOff('stock');
  const uoms = useCatalogRows('uom');
  const items = useCatalogRows('item');
  const values = draft.values;
  const products = draft.lines.products ?? [];
  const figure = (value: unknown): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1000) / 1000),
      i18n.language,
    );
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const itemField = description.lines
    .find((line) => line.key === 'products')
    ?.fields.find((field) => field.name === 'itemId');
  // Keys of the rows added here: each new row needs its own.
  const [added, setAdded] = useState(0);

  const setProducts = (
    rows: readonly LineDraft[],
    patch: Record<string, string> = {},
  ): void =>
    onChange?.({
      ...draft,
      values: { ...values, ...patch },
      lines: { ...draft.lines, products: rows },
    });
  const patchRow = (key: string, patch: Record<string, string>): void =>
    setProducts(
      products.map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...patch } } : row,
      ),
    );
  const add = (): void => {
    setProducts([
      ...products,
      {
        key: `added-${added}`,
        values: Object.fromEntries(
          Object.keys(products[0]?.values ?? { itemId: '' }).map((name) => [
            name,
            '',
          ]),
        ),
      },
    ]);
    setAdded(added + 1);
  };

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const row = /^lines\.products\.(\d+)\./u.exec(path);
    const field = byName.get(path);
    const name = row
      ? items.name(products[Number(row[1])]?.values.itemId ?? '')
      : field
        ? t(field.title)
        : '';
    return { field: path, label: name ? `${name}: ${message}` : message };
  });

  // The item the others have to go through the same operations as.
  const firstItem = products.find((row) => !row.key.startsWith('added-'))
    ?.values.itemId;

  const rows: Line[] = products.map((row) => ({
    ...row.values,
    id: row.key,
  }));
  const indexOf = (id: string): number =>
    products.findIndex((row) => row.key === id);
  const problemOf = (id: string, name: string): string | undefined =>
    problems[`lines.products.${indexOf(id)}.${name}`];

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: words('item'),
      role: 'name',
      width: 'minmax(14rem,1fr)',
      keepFloor: true,
      required: true,
    },
    {
      key: 'qty',
      header: words('toMake'),
      role: 'quantity',
      width: '9rem',
      required: true,
    },
    { key: 'uom', header: view('uom'), role: 'text', width: SHORT_WIDTH.uom },
    { key: 'remove', header: '', role: 'text', width: '3rem' },
  ];
  const cell = (row: Line, column: DocLineColumn): ReactNode => {
    const itemId = textOf(row.itemId);
    const name = items.name(itemId) || textOf(row.itemName);
    switch (column.key) {
      case 'item': {
        const problem = problemOf(row.id, 'itemId');
        // A row added here names its item; a row of the order keeps the one it has.
        if (row.id.startsWith('added-'))
          return itemField ? (
            <span className='grid w-full min-w-0 gap-1'>
              <DocControl
                docType={WORK_ORDER_KEY}
                field={itemField}
                id={`${idPrefix}-product-${row.id}`}
                label={words('item')}
                value={itemId}
                onChange={(next) =>
                  patchRow(row.id, { itemId: next, bomId: '', uomId: '' })
                }
                head={values}
                refs={refs}
                invalid={Boolean(problem)}
                clearable={false}
                className='w-full min-w-0'
              />
              {problem ? (
                <span className='text-13 text-destructive'>{problem}</span>
              ) : null}
            </span>
          ) : null;
        const parts = partsOf(row);
        return (
          <ShortItem itemCode={itemId} title={name}>
            <span className='grid min-w-0'>
              <span data-short-item-name>{name}</span>
              {parts.length ? (
                <span className='text-13 font-normal text-muted-foreground'>
                  {parts
                    .map((part) => `${part.number} (${figure(part.qty)})`)
                    .join(', ')}
                </span>
              ) : null}
              {problem ? (
                <span className='text-13 font-normal text-destructive'>
                  {problem}
                </span>
              ) : null}
            </span>
          </ShortItem>
        );
      }
      case 'qty': {
        const problem = problemOf(row.id, 'qty');
        return (
          <span className='grid w-full gap-1'>
            <NumberCell
              id={`${idPrefix}-qty-${row.id}`}
              unit='number'
              label={`${words('toMake')} ${name}`}
              value={textOf(row.qty)}
              invalid={Boolean(problem)}
              onChange={(next) => patchRow(row.id, { qty: next })}
              className='w-full text-right font-semibold pointer-coarse:h-11'
            />
            {problem ? (
              <span className='text-13 text-destructive'>{problem}</span>
            ) : null}
          </span>
        );
      }
      case 'uom':
        return (
          // As high as the quantity box beside it, so the two read on one line.
          <span className='flex h-7 items-center pointer-coarse:h-11'>
            {uoms.name(
              textOf(row.uomId) || textOf(items.byId.get(itemId)?.uom),
            )}
          </span>
        );
      default:
        // The order keeps at least one item.
        return products.length > 1 ? (
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            className='pointer-coarse:size-11'
            aria-label={`${t('manufacturingScreens.make.remove')} ${name}`}
            onClick={() =>
              setProducts(products.filter((one) => one.key !== row.id))
            }
          >
            <X />
          </Button>
        ) : null;
    }
  };

  const materials: Line[] = rowsOf(record ?? {}, 'items').map((row, index) => ({
    ...row,
    id: textOf(row.id) || String(index),
  }));
  const materialColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: view('material'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'need',
      header: view('needed'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: view('uom'), role: 'text', width: SHORT_WIDTH.uom },
  ];
  const materialName = (row: Row): string =>
    items.name(textOf(row.itemId)) || textOf(row.itemName);
  const materialCell = (row: Line, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <ShortItem itemCode={textOf(row.itemId)} title={materialName(row)}>
            <span className='truncate'>{materialName(row)}</span>
          </ShortItem>
        );
      case 'need':
        return figure(row.requiredQty);
      default:
        return uoms.name(textOf(row.uomId));
    }
  };

  // The materials shown are those last saved.
  const stored = rowsOf(record ?? {}, 'products');
  const changed =
    stored.length !== products.length ||
    stored.some(
      (row, index) =>
        textOf(row.itemId) !== products[index].values.itemId ||
        numberOf(row.qty) !== numberOf(products[index].values.qty),
    );

  const control = (
    name: string,
    label: string,
    patchRows?: boolean,
  ): ReactNode => {
    const field = byName.get(name);
    return field ? (
      <ShortFact
        name={name}
        label={label}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DocControl
          docType={WORK_ORDER_KEY}
          field={field}
          id={fieldId(idPrefix, name)}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) =>
            // Each item carries the warehouse it is received into: the one chosen here is for all of them.
            patchRows
              ? setProducts(
                  products.map((row) => ({
                    ...row,
                    values: { ...row.values, [name]: next },
                  })),
                  { [name]: next },
                )
              : onChange?.({ ...draft, values: { ...values, [name]: next } })
          }
          head={values}
          refs={refs}
          invalid={Boolean(problems[name])}
          clearable={name.endsWith('Date')}
          bare
          clamp={name.endsWith('WarehouseId') ? 2 : 1}
          className='w-full min-w-0'
        />
      </ShortFact>
    ) : null;
  };

  return (
    <ShortForm
      className='mfg-short mfg-wo'
      strip={<DocErrorStrip errors={errors} />}
      left={
        <ShortFacts>
          {/* Project edition: dtvina, the day the plan of production lays the work out from. */}
          {control('plannedStartDate', t('dtvPlan.orders.start'))}
          {control('expectedEndDate', short('end'))}
          {noStock ? null : control('sourceWarehouseId', short('from'))}
          {noStock ? null : control('fgWarehouseId', short('to'), true)}
          {!noStock && (!values.wipWarehouseId || problems.wipWarehouseId)
            ? control('wipWarehouseId', short('wip'))
            : null}
          {byName.has('remarks') ? (
            <ShortFact
              name='remarks'
              label={short('note')}
              htmlFor={fieldId(idPrefix, 'remarks')}
              error={problems.remarks}
            >
              <Input
                id={fieldId(idPrefix, 'remarks')}
                value={values.remarks ?? ''}
                placeholder={short('noteHint')}
                onChange={(event) =>
                  onChange?.({
                    ...draft,
                    values: { ...values, remarks: event.target.value },
                  })
                }
              />
            </ShortFact>
          ) : null}
        </ShortFacts>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            sendInline
            busy={bar.busy}
            primary={{
              label: t('manufacturingScreens.workOrder.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={words('goods')}
        count={words('codes', { count: products.length })}
      >
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:h-11'
          data-draft-add
          onClick={add}
        >
          <Plus data-icon='inline-start' />
          {words('addItem')}
        </Button>
      </ShortToolbar>
      {/* Said over the table: a row is as high as its box. */}
      {firstItem
        ? products
            .filter(
              (row) =>
                row.key.startsWith('added-') &&
                row.values.itemId &&
                row.values.itemId !== firstItem,
            )
            .map((row) => (
              <FitNote
                key={row.key}
                first={firstItem}
                item={textOf(row.values.itemId)}
                name={items.name(row.values.itemId)}
              />
            ))
        : null}
      <ShortTable className='mfg-draft mfg-draft-goods'>
        <DocLines<Line>
          mode='view'
          short
          shortCardColumns={['qty', 'uom', 'remove']}
          tableId={`${WORK_ORDER_KEY}.draftGoods`}
          rows={rows}
          columns={columns}
          renderCell={cell}
          cellDeps={[
            t,
            i18n.language,
            draft,
            problems,
            items.rows,
            uoms.rows,
            refs,
          ]}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => items.name(textOf(row.itemId))}
        />
      </ShortTable>
      <ShortToolbar
        title={view('materials')}
        count={
          changed
            ? words('onSave')
            : words('merged', { count: products.length })
        }
      />
      <ShortTable className='mfg-draft'>
        <DocLines<Line>
          mode='view'
          short
          shortCardColumns={['need', 'uom']}
          tableId={`${WORK_ORDER_KEY}.draftMaterials`}
          rows={materials}
          columns={materialColumns}
          renderCell={materialCell}
          cellDeps={[t, i18n.language, items.rows, uoms.rows]}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={materialName}
        />
      </ShortTable>
    </ShortForm>
  );
}
