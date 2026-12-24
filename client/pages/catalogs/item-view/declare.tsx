import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Lock, Plus, X } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { CatalogRefs } from '#components/document-list';
import { DatePicker } from '#components/date-picker';
import { FieldError } from '#components/overlay';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import { useFeatureOff } from '#lib/features';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useMediaQuery } from '#components/list-detail/layout';

import { newLineKey } from '../../purchasing/model.js';
import { numberText, type ItemPanel } from '../../stock/data.js';
import { ItemAccountBlock } from '../../stock/item-stock-fields.js';
import { MoneyInput } from '../money-input.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { CatalogFields, type CatalogFieldsProps } from '../fields.js';
import { afterSet } from '../form-derive.js';
import {
  formFields,
  type CatalogDraft,
  type LineDraft,
} from '../form-model.js';
import { ChoiceField } from '../inputs.js';
import {
  Amount,
  Attributes,
  Conversions,
  ItemKindPicker,
  LotFields,
  Pick,
  Reorders,
} from '../item-short.js';
import { fieldId } from '../noun.js';
import { maxShown, withMax } from '../reorder-values.js';

import type { OverviewWarehouse } from './data.js';

/** The fields and line tables this tab, the left column and the barcode tab draw; the rest go under "Khác". */
const PLACED_FIELDS = [
  'name',
  'itemType',
  'code',
  'hasVariants',
  'isStockItem',
  'hasBatchNo',
  'hasExpiryDate',
  'shelfLifeInDays',
  'createNewBatch',
  'hasSerialNo',
  'valuationRate',
  'endOfLife',
  'itemGroup',
  'uom',
  'standardPrice',
  'defaultWarehouse',
];
const PLACED_LINES = ['uoms', 'barcodes', 'itemReorders', 'variantAttributes'];

function Panel({
  title,
  className,
  children,
}: {
  readonly title: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      className={cn(
        '@container/card grid min-w-0 content-start gap-[15px] rounded-[14px] border bg-card px-[18px] py-[17px] text-[14px] [&_[data-slot=input-group]]:h-[42px] [&_[data-slot=input-group]]:rounded-[10px] [&_[data-slot=input]]:h-[42px] [&_[data-slot=input]]:rounded-[10px] [&_[data-slot=date-picker]_button:first-child]:min-h-[42px]',
        className,
      )}
    >
      <h3 className='text-[16px] font-bold'>{title}</h3>
      {children}
    </section>
  );
}

export interface ItemDeclareProps extends Omit<
  CatalogFieldsProps,
  'onChange' | 'linesOnly' | 'linesExcept' | 'only'
> {
  /** `undefined` while the record is only read. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly ledgerRows: number;
  /** The stock account that applies, shown where Kế toán is on. */
  readonly panel?: ItemPanel;
  readonly nextBatch: string | null;
  readonly refs?: CatalogRefs;
  /** The stored code, shown and never changed. */
  readonly code: string | null;
  /** What each watched warehouse holds and misses, for "Hiện nay". */
  readonly now: readonly OverviewWarehouse[];
}

/** "Khai báo" (mock mau-xem-mat-hang-khai-bao): what the item is, how its stock is kept, and the minimum and maximum. */
export function ItemDeclare(props: ItemDeclareProps): ReactElement {
  const {
    config,
    description,
    draft,
    onChange,
    problems = {},
    refs,
    idPrefix,
    ledgerRows,
    panel,
    nextBatch,
    code,
    now,
  } = props;
  const { t, i18n } = useTranslation();
  const wide = useMediaQuery('(min-width: 1360px)');
  // Names are needed only for the lines of the conversions; the stock unit's own name comes with the record.
  const uoms = useCatalogRows('uom', (draft.lines.uoms?.length ?? 0) > 0);
  const noAccounting = useFeatureOff('accounting');
  const byName = new Map(
    formFields(description).map((field) => [field.name, field]),
  );
  const lineOf = (key: string) =>
    description.lines.find((line) => line.key === key);
  const values = draft.values;
  const editable = Boolean(onChange);
  const stockUom = values.uom ?? '';
  const unit = refs?.uom?.[stockUom]?.name ?? uoms.name(stockUom);
  const goods = (values.itemType ?? 'goods') === 'goods';
  const stocked = goods && values.isStockItem !== 'false';
  const moved = ledgerRows > 0;

  // Two sets in a row (a switch that turns others off) must build on each other.
  const heldRef = useRef(draft);
  useLayoutEffect(() => {
    heldRef.current = draft;
  });
  const commit = (next: CatalogDraft): void => {
    heldRef.current = next;
    onChange?.(next);
  };
  const set = (name: string, value: string): void =>
    commit(
      afterSet(
        config,
        {
          ...heldRef.current,
          values: { ...heldRef.current.values, [name]: value },
        },
        name,
        { creating: false },
      ),
    );
  const rowsOf = (key: string): readonly LineDraft[] =>
    heldRef.current.lines[key] ?? [];
  const setRows = (key: string, rows: readonly LineDraft[]): void =>
    commit({
      ...heldRef.current,
      lines: { ...heldRef.current.lines, [key]: rows },
    });
  const patch = (
    key: string,
    rowKey: string,
    change: (
      row: Readonly<Record<string, string>>,
    ) => Readonly<Record<string, string>>,
  ): void =>
    setRows(
      key,
      rowsOf(key).map((row) =>
        row.key === rowKey ? { ...row, values: change(row.values) } : row,
      ),
    );
  const add = (key: string, start: Record<string, string> = {}): void =>
    setRows(key, [
      ...rowsOf(key),
      { key: newLineKey(rowsOf(key).length), values: start },
    ]);
  const remove = (key: string, rowKey: string): void =>
    setRows(
      key,
      rowsOf(key).filter((row) => row.key !== rowKey),
    );
  const common = {
    place: props.place,
    config,
    description,
    draft,
    onChange: onChange ? commit : undefined,
    problems,
    refs,
    mode: 'edit' as const,
    idPrefix,
    recordId: props.recordId,
  };
  const rest = formFields(description)
    .map((field) => field.name)
    .filter((name) => !PLACED_FIELDS.includes(name));
  const restLines = description.lines
    .map((line) => line.key)
    .filter((key) => !PLACED_LINES.includes(key));

  const reorders = draft.lines.itemReorders ?? [];
  const reorderFields = lineOf('itemReorders')?.fields ?? [];
  const current = (row: LineDraft): ReactNode => {
    const house = now.find((one) => one.warehouse === row.values.warehouse);
    if (!house) return null;
    // The server's figure is for the levels as saved: dimmed while the row says other numbers.
    const stale =
      Number(row.values.reorderLevel || 0) !== (house.level ?? 0) ||
      Number(maxShown(row.values) || 0) !== (house.max ?? 0);
    return (
      <span
        className={cn('grid text-13', stale && 'opacity-50')}
        data-slot='reorder-now'
        data-stale={stale || undefined}
      >
        <b
          className={
            house.need > 0 ? 'text-destructive' : 'text-tone-green-foreground'
          }
        >
          {house.need > 0
            ? t('itemView.needMore', {
                qty: numberText(house.need, i18n.language, 3),
              })
            : t('itemView.enough')}
        </b>
        <span className='text-muted-foreground'>
          {t('itemView.holding', {
            qty: numberText(house.qty, i18n.language, 3),
          })}
        </span>
      </span>
    );
  };

  return (
    <div data-slot='item-declare' className='@container/declare grid gap-5'>
      {/* A record turned off, or one this person may not change, is read only as a whole. */}
      <fieldset disabled={!editable} className='contents'>
        <div className='grid items-start gap-4 @min-[48rem]/declare:grid-cols-2'>
          <Panel title={t('itemView.general')}>
            <CatalogFields {...common} only={['name']} />
            <div className='flex flex-wrap items-end gap-4'>
              {byName.has('itemType') ? (
                <div className='grid gap-1 [&_[data-slot=doc-kind-picker]]:h-[44px] pointer-coarse:[&_[data-slot=doc-kind-picker]]:h-[52px] pointer-coarse:[&_[data-slot=doc-kind-picker]>button]:h-[44px] [&_[data-slot=doc-kind-picker]]:rounded-[11px] [&_[data-slot=doc-kind-picker]]:p-1 [&_[data-slot=doc-kind-picker]>button]:h-[36px] [&_[data-slot=doc-kind-picker]>button]:rounded-lg [&_[data-slot=doc-kind-picker]>button]:px-4'>
                  <span className='text-13 font-medium text-muted-foreground'>
                    {t(byName.get('itemType')!.title)}
                  </span>
                  <ItemKindPicker
                    field={byName.get('itemType')!}
                    value={values.itemType ?? ''}
                    onChange={(next) => set('itemType', next)}
                  />
                </div>
              ) : null}
              {code ? (
                <div className='grid min-w-48 flex-1 gap-1'>
                  <span className='text-13 font-medium text-muted-foreground'>
                    {t('itemView.code')}
                  </span>
                  <span className='flex h-[44px] items-center justify-between gap-3 rounded-[10px] border bg-muted/40 px-3 pointer-coarse:h-[52px]'>
                    <span>{code}</span>
                    <span className='text-13 text-muted-foreground'>
                      {t('itemView.fixed')}
                    </span>
                  </span>
                </div>
              ) : null}
            </div>
            {lineOf('uoms') ? (
              <Conversions
                rows={draft.lines.uoms ?? []}
                stockUom={stockUom}
                stockUnit={unit}
                refs={refs}
                problems={problems}
                idPrefix={idPrefix}
                uomName={uoms.name}
                onAdd={() => add('uoms')}
                onRemove={(key) => remove('uoms', key)}
                onFactor={(key, factor) =>
                  patch('uoms', key, (row) => ({
                    ...row,
                    conversionFactor: factor,
                  }))
                }
                onPick={(key, uom) =>
                  patch('uoms', key, (row) => ({ ...row, uom }))
                }
                onFetched={(key, uom, apply) =>
                  patch('uoms', key, (row) =>
                    row.uom === uom ? apply(row) : row,
                  )
                }
                parent={values}
              />
            ) : null}
            {byName.has('hasVariants') ? (
              <div
                data-field='hasVariants'
                className='grid gap-3 border-t pt-3'
              >
                <label className='flex min-h-11 cursor-pointer items-center justify-between gap-3'>
                  <span className='grid'>
                    <span className='font-semibold'>
                      {t(byName.get('hasVariants')!.title)}
                    </span>
                    <span className='text-13 text-muted-foreground'>
                      {t('shortForms.item.variantsHint')}
                    </span>
                  </span>
                  <Switch
                    aria-label={t(byName.get('hasVariants')!.title)}
                    checked={values.hasVariants === 'true'}
                    disabled={!editable || Boolean(values.variantOf)}
                    onCheckedChange={(next) =>
                      set('hasVariants', next ? 'true' : 'false')
                    }
                  />
                </label>
                {values.hasVariants === 'true' || values.variantOf ? (
                  <Attributes
                    rows={draft.lines.variantAttributes ?? []}
                    refs={refs}
                    problems={problems}
                    idPrefix={idPrefix}
                    fields={lineOf('variantAttributes')?.fields ?? []}
                    onAdd={() => add('variantAttributes')}
                    onRemove={(key) => remove('variantAttributes', key)}
                    onPatch={(key, change) =>
                      patch('variantAttributes', key, (row) => ({
                        ...row,
                        ...change,
                      }))
                    }
                  />
                ) : null}
              </div>
            ) : null}
          </Panel>
          {goods ? (
            <Panel title={t('itemView.stockRules')}>
              {byName.has('isStockItem') ? (
                <label
                  data-field='isStockItem'
                  className='flex min-h-11 cursor-pointer items-center justify-between gap-3'
                >
                  <span className='grid'>
                    <span className='font-semibold'>
                      {t(byName.get('isStockItem')!.title)}
                    </span>
                    {moved ? (
                      <span className='text-13 text-muted-foreground'>
                        {t('itemView.moved', { count: ledgerRows })}
                      </span>
                    ) : null}
                  </span>
                  <span className='flex items-center gap-2'>
                    {moved ? (
                      <Lock
                        aria-hidden
                        className='size-4 text-muted-foreground'
                      />
                    ) : null}
                    <Switch
                      aria-label={t(byName.get('isStockItem')!.title)}
                      checked={values.isStockItem !== 'false'}
                      disabled={!editable || moved}
                      onCheckedChange={(next) =>
                        set('isStockItem', next ? 'true' : 'false')
                      }
                    />
                  </span>
                </label>
              ) : null}
              {stocked ? (
                <LotFields
                  values={values}
                  shown={(name) => byName.has(name)}
                  locked={!editable || moved}
                  lockReason={
                    // The reason is said once, under "Quản lý kho" above.
                    moved && !byName.has('isStockItem')
                      ? t('itemView.moved', { count: ledgerRows })
                      : undefined
                  }
                  spread
                  hint={
                    nextBatch && values.hasBatchNo === 'true'
                      ? t('itemView.nextBatch', { batch: nextBatch })
                      : undefined
                  }
                  idPrefix={idPrefix}
                  problems={problems}
                  set={set}
                />
              ) : null}
              {stocked && byName.has('hasSerialNo') ? (
                <label
                  data-field='hasSerialNo'
                  className='flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t pt-3'
                >
                  <span className='font-semibold'>
                    {t(byName.get('hasSerialNo')!.title)}
                  </span>
                  <Switch
                    aria-label={t(byName.get('hasSerialNo')!.title)}
                    checked={values.hasSerialNo === 'true'}
                    disabled={!editable || moved}
                    onCheckedChange={(next) =>
                      set('hasSerialNo', next ? 'true' : 'false')
                    }
                  />
                </label>
              ) : null}
              {stocked && byName.has('valuationRate') ? (
                <div
                  data-field='valuationRate'
                  className='flex flex-wrap items-center justify-between gap-3 border-t pt-3'
                >
                  <span className='grid min-w-0 flex-1'>
                    <label
                      htmlFor={fieldId(idPrefix, 'valuationRate')}
                      className='font-semibold'
                    >
                      {t('stockUi.item.valuationRate')}
                    </label>
                    <span className='text-13 text-muted-foreground'>
                      {t('stockUi.item.valuationRateHint')}
                    </span>
                  </span>
                  <span className='w-36'>
                    <MoneyInput
                      id={fieldId(idPrefix, 'valuationRate')}
                      value={values.valuationRate ?? ''}
                      invalid={Boolean(problems.valuationRate)}
                      readOnly={!editable}
                      suffixClassName='hidden'
                      onChange={(next) => set('valuationRate', next)}
                    />
                  </span>
                  {problems.valuationRate ? (
                    <FieldError>{problems.valuationRate}</FieldError>
                  ) : null}
                </div>
              ) : null}
              {byName.has('endOfLife') ? (
                <div
                  data-field='endOfLife'
                  className='flex flex-wrap items-center justify-between gap-3 border-t pt-3'
                >
                  <span className='font-semibold'>
                    {t('itemView.endOfLife')}
                  </span>
                  <span className='w-44'>
                    <DatePicker
                      id={fieldId(idPrefix, 'endOfLife')}
                      label={t('itemView.endOfLife')}
                      placeholder={t('stockUi.item.endOfLifeNone')}
                      value={values.endOfLife ?? ''}
                      clearable
                      disabled={!editable}
                      onChange={(next) => set('endOfLife', next)}
                    />
                  </span>
                </div>
              ) : null}
              {panel?.isStockItem && !noAccounting ? (
                <div className='border-t pt-3'>
                  <ItemAccountBlock panel={panel} />
                </div>
              ) : null}
            </Panel>
          ) : null}
        </div>
        {stocked && lineOf('itemReorders') ? (
          <section
            data-field='itemReorders'
            className='@container/card grid gap-2'
          >
            {wide ? (
              <>
                <h3 className='flex flex-wrap items-baseline gap-3 text-[16px] font-bold'>
                  {t('shortForms.item.reorder')}
                  <span className='text-[13px] font-medium text-muted-foreground'>
                    {t('itemView.levelsNote')}
                  </span>
                </h3>
                <div className='overflow-x-auto rounded-[14px] border text-[14px]'>
                  <Table
                    data-column-lines
                    // The boxes of a row stand bare except the two numbers (mock mau-xem-mat-hang-khai-bao).
                    className='table-fixed [&_[data-slot=catalog-picker]]:w-full [&_[data-slot=catalog-picker]]:border-0 [&_[data-slot=catalog-picker]]:pl-0 [&_[data-slot=catalog-picker]]:pr-6 [&_[data-slot=catalog-picker]>svg]:right-0 [&_[data-slot=catalog-picker]]:shadow-none [&_td]:px-2 [&_th]:px-2 [&_th]:whitespace-nowrap [&_[data-slot=table-head]]:h-[40px]! [&_[data-slot=data-table-filler]]:h-[40px]! [&_td]:h-[62px] [&_td]:align-middle [&_[data-slot=catalog-picker]]:h-auto [&_[data-slot=catalog-picker]]:min-h-8 [&_[data-slot=catalog-picker]_*]:whitespace-normal [&_[data-slot=catalog-picker]_*]:text-left [&_[data-slot=toggle-group]]:gap-0.5 [&_[data-slot=toggle-group]]:rounded-[11px] [&_[data-slot=toggle-group]]:bg-muted [&_[data-slot=toggle-group]]:p-1 [&_[data-slot=toggle-group-item]]:rounded-lg! [&_[data-slot=toggle-group-item]]:border-0! [&_[data-slot=toggle-group-item]]:bg-transparent [&_[data-slot=toggle-group-item]]:px-2 [&_[data-slot=toggle-group-item]]:text-[13px] [&_[data-slot=toggle-group-item][data-pressed]]:bg-background! [&_[data-slot=toggle-group-item][data-pressed]]:font-semibold [&_[data-slot=toggle-group-item][data-pressed]]:text-foreground! [&_[data-slot=toggle-group-item][data-pressed]]:shadow-sm'
                  >
                    <colgroup>
                      <col className='w-[16%]' />
                      <col className='w-[9%]' />
                      <col className='w-[9%]' />
                      <col className='w-[26%]' />
                      <col className='w-[10%]' />
                      <col className='w-[14%]' />
                      <col />
                      <col className='w-10' />
                    </colgroup>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('shortForms.item.watch')}</TableHead>
                        <TableHead className='text-right'>
                          {t('shortForms.item.minimum')}
                        </TableHead>
                        <TableHead className='text-right'>
                          {t('shortForms.item.maximum')}
                        </TableHead>
                        <TableHead>{t('shortForms.item.method')}</TableHead>
                        <TableHead>{t('shortForms.item.takeFrom')}</TableHead>
                        <TableHead>{t('itemView.sumGroup')}</TableHead>
                        <TableHead>{t('itemView.now')}</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reorders.map((row, index) => {
                        const at = (name: string) =>
                          problems[`lines.itemReorders.${index}.${name}`];
                        const id = (name: string) =>
                          fieldId(idPrefix, `itemReorders-${index}-${name}`);
                        const change = (next: Record<string, string>) =>
                          patch('itemReorders', row.key, (values) => ({
                            ...withMax(values),
                            ...next,
                          }));
                        const house = (
                          name:
                            'warehouse' | 'fromWarehouse' | 'warehouseGroup',
                          label: string,
                        ) => (
                          <>
                            <Pick
                              target='warehouse'
                              path={`itemReorders.${name}`}
                              id={id(name)}
                              label={label}
                              value={row.values[name] ?? ''}
                              name={
                                refs?.warehouse?.[row.values[name] ?? '']?.name
                              }
                              invalid={Boolean(at(name))}
                              clearable={name === 'warehouseGroup'}
                              placeholder={
                                name === 'warehouseGroup'
                                  ? t('shortForms.item.noGroup')
                                  : undefined
                              }
                              className='w-full min-w-0'
                              onChange={(next) => change({ [name]: next })}
                            />
                            {at(name) ? (
                              <FieldError>{at(name)}</FieldError>
                            ) : null}
                          </>
                        );
                        const wrongMax =
                          at('maxLevel') ??
                          (at('reorderQty')
                            ? t('shortForms.item.maxRequired')
                            : undefined);
                        return (
                          <TableRow key={row.key} data-slot='reorder-row'>
                            <TableCell className='align-top'>
                              {house('warehouse', t('shortForms.item.watch'))}
                            </TableCell>
                            <TableCell className='align-top'>
                              <Amount
                                id={id('reorderLevel')}
                                label={t('shortForms.item.minimum')}
                                value={row.values.reorderLevel ?? ''}
                                unit=''
                                invalid={Boolean(at('reorderLevel'))}
                                onChange={(next) =>
                                  change({ reorderLevel: next })
                                }
                              />
                              {at('reorderLevel') ? (
                                <FieldError>{at('reorderLevel')}</FieldError>
                              ) : null}
                            </TableCell>
                            <TableCell className='align-top'>
                              <Amount
                                id={id('maxLevel')}
                                label={t('shortForms.item.maximum')}
                                value={maxShown(row.values)}
                                unit=''
                                invalid={Boolean(wrongMax)}
                                onChange={(next) => change({ maxLevel: next })}
                              />
                              {wrongMax ? (
                                <FieldError>{wrongMax}</FieldError>
                              ) : null}
                            </TableCell>
                            <TableCell className='align-top'>
                              <ChoiceField
                                id={id('purpose')}
                                label={t('shortForms.item.method')}
                                value={row.values.purpose ?? ''}
                                options={(
                                  reorderFields.find(
                                    (field) => field.name === 'purpose',
                                  )?.options ?? []
                                ).map((option) => ({
                                  value: option.value,
                                  label: t(option.title),
                                }))}
                                clearable={false}
                                onChange={(next) =>
                                  change({
                                    purpose: next,
                                    ...(next === 'transfer'
                                      ? {}
                                      : { fromWarehouse: '' }),
                                  })
                                }
                              />
                            </TableCell>
                            <TableCell className='align-top'>
                              {row.values.purpose === 'transfer'
                                ? house(
                                    'fromWarehouse',
                                    t('shortForms.item.takeFrom'),
                                  )
                                : null}
                            </TableCell>
                            <TableCell className='align-top'>
                              {house(
                                'warehouseGroup',
                                t('shortForms.item.sumGroup'),
                              )}
                            </TableCell>
                            <TableCell>{current(row)}</TableCell>
                            <TableCell className='w-12 align-top'>
                              {editable ? (
                                <Button
                                  type='button'
                                  variant='ghost'
                                  size='icon'
                                  aria-label={t('shortForms.item.remove', {
                                    row: index + 1,
                                  })}
                                  onClick={() =>
                                    remove('itemReorders', row.key)
                                  }
                                >
                                  <X aria-hidden />
                                </Button>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {editable ? (
                    <div className='border-t px-2 py-1'>
                      <Button
                        type='button'
                        variant='ghost'
                        className='text-primary'
                        onClick={() =>
                          add('itemReorders', { purpose: 'purchase' })
                        }
                      >
                        <Plus aria-hidden />
                        {t('shortForms.item.addWarehouse')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              // Under 1360px the table's eight columns do not fit beside the left column: one block a warehouse.
              <div className={cn('grid gap-2')}>
                <Reorders
                  rows={reorders}
                  unit={unit}
                  refs={refs}
                  problems={problems}
                  idPrefix={idPrefix}
                  fields={reorderFields}
                  now={current}
                  onAdd={() => add('itemReorders', { purpose: 'purchase' })}
                  onRemove={(key) => remove('itemReorders', key)}
                  onPatch={(key, change) =>
                    patch('itemReorders', key, (values) => ({
                      ...withMax(values),
                      ...change,
                    }))
                  }
                />
              </div>
            )}
          </section>
        ) : null}
        {rest.length || restLines.length ? (
          // Hidden while nothing in it is drawn: the fields left over may all be ones this project leaves out.
          <Panel
            title={t('shortForms.item.other')}
            className='[&:not(:has([data-field]))]:hidden'
          >
            {rest.length ? <CatalogFields {...common} only={rest} /> : null}
            {restLines.length ? (
              <CatalogFields {...common} linesOnly={restLines} />
            ) : null}
          </Panel>
        ) : null}
      </fieldset>
    </div>
  );
}
