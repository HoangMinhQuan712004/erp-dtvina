import { useApiClient } from '@nocobase/app-client';
import { needsHeadWarehouse, useServiceItems } from '#hooks/use-services-only';
import { useMediaQuery } from '#components/list-detail/layout';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useMemo,
  useRef,
  useEffect,
  useEffectEvent,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ShoppingCart, Truck, Upload } from 'lucide-react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocumentFrame,
  DocView,
  DOC_INVALID_CLASS,
  focusDocField,
  useOpenRowControl,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import {
  ShortChoices,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortMore,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { shortCompanyName } from '#components/short-form/tax-names';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { Input } from '#components/ui/input';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
  textOf,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { newLineKey, numberOf } from '../model.js';
import { OptionalRow } from '../optional-row.js';
import { useLineStock, useRecordReader } from '../shared-hooks.js';
import { REQUEST_KEY } from './model.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
export const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/** On a phone the head's fields stand two to a row (as the purchase order). */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=purpose]]:col-span-2';

export interface RequestFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the request is read only (cancelled, or a viewer without the right to edit). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** A request being made: the cursor starts in "Ngày cần" (short form, mouse and keyboard only). */
  readonly focusDate?: boolean;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    /** On a phone a draft's send step stands in the bar beside "Lưu nháp". */
    readonly send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    };
  };
}

/** What a person's choice brings with it on a line: the unit it is bought or kept in. */
function useRequestDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
) {
  const api = useApiClient();
  const record = useRecordReader();
  // Written by each choice before the next render, so two answers in a row build on each other.
  const nowRef = useRef(draft);
  useEffect(() => {
    nowRef.current = draft;
  });
  const commit = (change: (held: CatalogDraft) => CatalogDraft): void => {
    const next = change(nowRef.current);
    nowRef.current = next;
    onChange?.(next);
  };
  const setValues = (patch: Record<string, string>): void =>
    commit((held) => ({ ...held, values: { ...held.values, ...patch } }));
  const items = (): readonly LineDraft[] => nowRef.current.lines.items ?? [];
  const setItems = (next: readonly LineDraft[]): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, items: next } }));
  const patchRow = (
    key: string,
    change: (held: LineDraft['values']) => LineDraft['values'],
  ): void =>
    setItems(
      items().map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  // A line that arrives filled in (from a report) keeps its quantity, which is counted in the stock unit.
  const fillItem = (key: string, id: string, inStockUnit = false): void => {
    void Promise.all([
      record('item', id),
      api
        .request<{
          data: Record<string, { units: { uom: string; factor: number }[] }>;
        }>({ path: `documents/item/units?ids=${encodeURIComponent(id)}` })
        .then((answer) => answer.data[id]?.units ?? [])
        .catch(() => []),
    ]).then(([found, units]) => {
      if (!found) return;
      const stockUom = textOf(found.uom);
      const bought =
        (nowRef.current.values.purpose || 'purchase') === 'purchase';
      const uom =
        (bought && !inStockUnit ? textOf(found.purchaseUom) : '') || stockUom;
      patchRow(key, (held) =>
        held.itemCode !== id
          ? held
          : {
              ...held,
              itemName: textOf(found.name),
              itemGroup: textOf(found.itemGroup),
              stockUom,
              uom,
              conversionFactor: String(
                units.find((unit) => unit.uom === uom)?.factor ?? 1,
              ),
            },
      );
    });
  };
  const pickItem = (key: string, id: string): void => {
    patchRow(key, () => ({ itemCode: id }));
    if (id) fillItem(key, id);
  };
  const [arrived] = useState(() =>
    (draft.lines.items ?? []).filter(
      (row) => row.values.itemCode && !row.values.stockUom,
    ),
  );
  const fill = useEffectEvent(() => {
    for (const row of arrived) fillItem(row.key, row.values.itemCode, true);
  });
  useEffect(() => fill(), []);
  return {
    setValues,
    patchRow,
    pickItem,
    addRow: (): void =>
      setItems([...items(), { key: newLineKey(items().length), values: {} }]),
    removeRow: (key: string): void =>
      setItems(items().filter((row) => row.key !== key)),
    /** A copy of the line, under it. */
    duplicateRow: (key: string): void => {
      const held = items();
      const at = held.findIndex((row) => row.key === key);
      if (at < 0) return;
      setItems([
        ...held.slice(0, at + 1),
        { key: newLineKey(held.length), values: { ...held[at].values } },
        ...held.slice(at + 1),
      ]);
    },
  };
}

/**
 * Yêu cầu vật tư being written: the add form and the draft, in the frame of the purchase order. An approved request is
 * drawn by `RequestProgress`, from the server's figures.
 */
export function RequestFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  bar,
  focusDate = false,
}: RequestFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noStock = useFeatureOff('stock');
  const noAccounting = useFeatureOff('accounting');
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const live = Boolean(onChange);
  // The short form (no full entry): every field of a line is a column, entered with Enter (chủ dự án 2026-12-22).
  const short = useFeatureOff('fullEntry') && live;
  const { setValues, patchRow, pickItem, addRow, removeRow, duplicateRow } =
    useRequestDraft(draft, onChange);
  const values = draft.values;
  const purpose = values.purpose || 'purchase';
  const phone = useMediaQuery('(max-width: 639px)');
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  // The head warehouse is asked only while a line of goods names none of its own (#288).
  const isService = useServiceItems(items.map((row) => row.values.itemCode));
  const needsWarehouse = needsHeadWarehouse(items, isService);
  useTrailingBlank(
    short,
    items.length ? (items[items.length - 1].values.itemCode ?? '') : undefined,
    items.length,
    addRow,
  );
  // A line's stock is that of its own warehouse, else the head's; a move looks at where the goods are taken from.
  const stockPlace = (row: LineDraft): string =>
    purpose === 'transfer'
      ? row.values.fromWarehouse || values.setFromWarehouse || ''
      : row.values.warehouse || values.setWarehouse || '';
  const stock = useLineStock(
    items.map((row) => ({
      itemCode: row.values.itemCode ?? '',
      warehouse: stockPlace(row),
    })),
    purpose !== 'transfer',
    live && !noStock,
  );
  const factOf = (row: LineDraft) =>
    stock.get(`${row.values.itemCode ?? ''}@${stockPlace(row)}`);
  useEffect(() => {
    if (!focusDate || !short) return;
    // A finger gets no keyboard it did not ask for.
    if (window.matchMedia?.('(pointer: coarse)').matches) return;
    // After the drawer has given its own first focus.
    const timer = window.setTimeout(
      () => document.getElementById(fieldId(idPrefix, 'scheduleDate'))?.focus(),
      150,
    );
    return () => window.clearTimeout(timer);
  }, [focusDate, short, idPrefix]);
  const figure = (value: number | string): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1e6) / 1e6),
      i18n.language,
    );

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const label = (name: string): string => {
    if (name === 'setWarehouse' && purpose === 'issue')
      return t('purchasingScreens.request.issueWarehouse');
    // Two boxes called "Kho nhận" confused (chủ dự án 2026-12-22): the head's is the common one, the line's its own.
    if (name === 'setWarehouse' && short)
      return t('shortForms.request.commonWarehouse');
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];
  const itemName = (row: LineDraft): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ??
        row.values.itemName ??
        '',
    );

  const itemCell = (row: LineDraft, index: number, id: string): ReactNode => {
    const field = lineField('itemCode');
    if (!live || !field)
      return <span className='break-words'>{itemName(row)}</span>;
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        line='items'
        id={id}
        label={t(field.title)}
        value={row.values.itemCode ?? ''}
        onChange={(next) => pickItem(row.key, next)}
        head={row.values}
        refs={refs}
        invalid={Boolean(errorOf(index, 'itemCode'))}
        clearable={false}
        // In the short form every cell is a box, a picked item too (approved mock).
        bare={!short}
        placeholder={t('purchasingScreens.pickItem')}
      />
    );
  };

  const stockCell = (row: LineDraft): ReactNode => {
    const fact = factOf(row);
    if (!fact) return null;
    // The short table has the unit in its own column, so the stock is a figure in that unit (chủ dự án 2026-12-22).
    if (short) {
      const factor = numberOf(row.values.conversionFactor) || 1;
      return (
        <span className='flex flex-col items-end leading-tight tabular-nums'>
          <span>{figure(fact.stockQty / factor)}</span>
          {(fact.incomingQty ?? 0) > 0 ? (
            <span className='text-12 whitespace-nowrap text-muted-foreground'>
              {t('purchasingScreens.order.incoming', {
                qty: figure((fact.incomingQty ?? 0) / factor),
              })}
            </span>
          ) : null}
        </span>
      );
    }
    return (
      <span className='tabular-nums'>
        {figure(fact.stockQty)}{' '}
        <span className='text-muted-foreground'>
          {uoms.name(row.values.stockUom || fact.stockUom)}
        </span>
      </span>
    );
  };

  // The quantity holds only its number; the unit is the next column (owner 2026-12-19, record-layout rule 22b).
  const qtyCell = (row: LineDraft, index: number, id: string): ReactNode =>
    live ? (
      <NumberCell
        id={id}
        value={row.values.qty ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, qty: next }))
        }
        unit='number'
        label={t('purchasingScreens.request.need')}
        invalid={Boolean(errorOf(index, 'qty'))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>{figure(row.values.qty ?? 0)}</span>
    );

  const uomCell = (row: LineDraft, id: string): ReactNode =>
    live ? (
      <ItemUnitSelect
        id={`${id}-unit`}
        itemId={row.values.itemCode || undefined}
        value={row.values.uom ?? ''}
        label={t('catalogs.fields.uom')}
        onChange={(next, factor) =>
          patchRow(row.key, (held) => ({
            ...held,
            uom: next,
            conversionFactor: String(factor ?? 1),
          }))
        }
        className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
      />
    ) : (
      <span>{uoms.name(row.values.uom || row.values.stockUom)}</span>
    );

  const supplierCell = (
    row: LineDraft,
    index: number,
    id: string,
  ): ReactNode => {
    const field = lineField('supplier');
    if (!field) return null;
    const whole = String(
      refs?.supplier?.[row.values.supplier ?? '']?.name ?? '',
    );
    const control = live ? (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        line='items'
        id={id}
        {...(short ? { nameAs: shortCompanyName } : {})}
        label={t('purchasingScreens.request.supplier')}
        value={row.values.supplier ?? ''}
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, supplier: next }))
        }
        head={row.values}
        refs={refs}
        invalid={Boolean(errorOf(index, 'supplier'))}
        clearable
        bare={!short && Boolean(row.values.supplier)}
        placeholder={
          short
            ? t('shortForms.request.nearest')
            : t('purchasingScreens.request.supplierHint')
        }
        className='w-full min-w-0'
      />
    ) : (
      <span className='break-words'>{whole}</span>
    );
    return live && short ? (
      <span className='contents' title={whole || undefined}>
        {control}
      </span>
    ) : (
      control
    );
  };

  // The short table keeps the column while the lines are being picked, so it does not come and go.
  const hasStock =
    live && !noStock && (short || items.some((row) => factOf(row)));
  const buying = purpose === 'purchase';

  const lineTitle = (name: string): string => {
    // A column is called what the head calls the same thing for this purpose.
    if (name === 'scheduleDate') return label('scheduleDate');
    if (name === 'warehouse')
      return purpose === 'issue'
        ? label('setWarehouse')
        : t('shortForms.request.ownWarehouse');
    if (name === 'fromWarehouse') return label('setFromWarehouse');
    const field = lineField(name);
    return field ? t(field.title) : name;
  };
  const lineColumn = (
    name: string,
    width: string,
    card: 'pair' | 'full',
  ): DocLineColumn[] =>
    lineField(name)
      ? [{ key: name, header: lineTitle(name), role: 'text', width, card }]
      : [];
  /** What an empty box of a line will take from the head (or the item), said faintly in the box itself. */
  const fallbackOf = (row: LineDraft, name: string): string | undefined => {
    if (name === 'scheduleDate')
      return values.scheduleDate
        ? short
          ? t('shortForms.request.followDate')
          : dayText(values.scheduleDate)
        : undefined;
    if (name === 'warehouse' && values.setWarehouse && purpose !== 'issue')
      return t('shortForms.request.followCommon');
    const id =
      name === 'fromWarehouse'
        ? values.setFromWarehouse
        : name === 'warehouse'
          ? values.setWarehouse || factOf(row)?.defaultWarehouse
          : undefined;
    return id ? warehouses.name(id) : undefined;
  };
  const lineCell = (
    row: LineDraft,
    name: string,
    index: number,
    id: string,
  ): ReactNode => {
    const field = lineField(name);
    if (!field) return null;
    // The blank line waiting for its item shows no defaults (mau-yeu-cau).
    if (short && !row.values.itemCode && name !== 'description') return null;
    const value = row.values[name] ?? '';
    const change = (next: string): void =>
      patchRow(row.key, (held) => ({ ...held, [name]: next }));
    const invalid = Boolean(errorOf(index, name));
    if (name === 'scheduleDate')
      return (
        <DatePicker
          typable
          id={id}
          label={lineTitle(name)}
          value={value}
          onChange={change}
          placeholder={fallbackOf(row, name)}
          className={cn('w-full min-w-0', invalid && DOC_INVALID_CLASS)}
        />
      );
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        line='items'
        id={id}
        label={lineTitle(name)}
        value={value}
        onChange={change}
        head={row.values}
        refs={refs}
        invalid={invalid}
        clearable
        oneLine={name === 'description'}
        placeholder={fallbackOf(row, name)}
        className='w-full min-w-0'
      />
    );
  };

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      // Room for a whole item name beside the other columns (chủ dự án 2026-12-22); a narrow pane scrolls sideways.
      width: short ? 'minmax(16.5rem,1fr)' : 'minmax(10.5rem,1fr)',
      keepFloor: true,
    },
    ...(hasStock
      ? [
          {
            key: 'stock',
            header: short
              ? t('shortForms.request.stock')
              : t('purchasingScreens.request.stock'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('purchasingScreens.request.need'),
      role: 'quantity',
      width: live ? '6rem' : '5.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('purchasingScreens.unitColumn'),
      role: 'text',
      width: live ? '6.5rem' : 'minmax(3.5rem,7rem)',
      card: 'pair',
    },
    ...(short ? lineColumn('scheduleDate', '9.5rem', 'pair') : []),
    ...(short && purpose === 'transfer'
      ? lineColumn('fromWarehouse', '13rem', 'pair')
      : []),
    ...(short && !noStock ? lineColumn('warehouse', '13rem', 'pair') : []),
    ...(buying
      ? [
          {
            key: 'supplier',
            header: t('purchasingScreens.request.supplier'),
            role: 'text' as const,
            width: short ? '13rem' : '14rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(short
      ? [
          ...lineColumn('description', 'minmax(11rem,1fr)', 'full'),
          ...lineColumn('project', '11rem', 'pair'),
          ...(noAccounting
            ? []
            : [
                ...lineColumn('costCenter', '11rem', 'pair'),
                ...lineColumn('expenseAccount', '11rem', 'pair'),
              ]),
        ]
      : []),
  ];

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'item':
        return itemCell(row, index, id);
      case 'stock':
        return stockCell(row);
      case 'qty':
        return qtyCell(row, index, id);
      case 'uom':
        return uomCell(row, id);
      case 'supplier':
        return short && !row.values.itemCode
          ? null
          : supplierCell(row, index, id);
      default:
        return lineCell(row, column.key, index, id);
    }
  };

  const idOf = (index: number, key: string): string =>
    fieldId(idPrefix, `items-${index}-${key}`);

  const editCard = (row: LineDraft, index: number): ReactNode => (
    <div className='grid gap-2 text-13'>
      {hasStock && factOf(row) ? (
        <div className='flex flex-wrap justify-between gap-x-3'>
          <span className='text-muted-foreground'>
            {t('purchasingScreens.request.stock')}
          </span>
          {stockCell(row)}
        </div>
      ) : null}
      <div className='min-w-0'>
        <div className='mb-1 text-12 text-muted-foreground'>
          {t('purchasingScreens.request.need')}
        </div>
        {qtyCell(row, index, idOf(index, 'qty'))}
      </div>
      {buying ? (
        <div className='min-w-0'>
          <div className='mb-1 text-12 text-muted-foreground'>
            {t('purchasingScreens.request.supplier')}
          </div>
          {supplierCell(row, index, idOf(index, 'supplier'))}
        </div>
      ) : null}
    </div>
  );

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    const general = t('purchasingScreens.details.goods');
    if (!live) {
      const info = (key: string, name: string, value: string): void => {
        if (value) found.push({ key, label: name, kind: 'info', value });
      };
      info(
        'description',
        t('purchasingScreens.details.description'),
        row.values.description !== itemName(row)
          ? (row.values.description ?? '')
          : '',
      );
      info(
        'scheduleDate',
        label('scheduleDate'),
        dayText(row.values.scheduleDate || values.scheduleDate || ''),
      );
      return found;
    }
    const control = (name: string, group: string, title?: string): void => {
      const field = lineField(name);
      if (!field) return;
      const id = idOf(index, name);
      const error = errorOf(index, name);
      const text = title ?? t(field.title);
      found.push({
        key: name,
        label: text,
        kind: 'edit',
        group,
        node: (
          <DocField label={text} error={error} htmlFor={id}>
            <DocControl
              docType={REQUEST_KEY}
              field={field}
              line='items'
              id={id}
              label={text}
              value={row.values[name] ?? ''}
              onChange={(next) =>
                patchRow(row.key, (held) => ({ ...held, [name]: next }))
              }
              head={row.values}
              refs={refs}
              invalid={Boolean(error)}
              clearable
            />
          </DocField>
        ),
      });
    };
    control('scheduleDate', general);
    if (!noStock) control('warehouse', general);
    if (purpose === 'transfer') control('fromWarehouse', general);
    control('description', general);
    const other = t('purchasingScreens.details.other');
    control('project', other);
    if (!noAccounting) {
      control('costCenter', other);
      control('expenseAccount', other);
    }
    return found;
  };

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = items[Number(line[1])];
      const field = lineField(line[2]);
      return {
        field: row?.key ?? path,
        label: t('purchasingScreens.rowError', {
          row: Number(line[1]) + 1,
          field: field ? t(field.title) : line[2],
          message,
        }),
        reveal: () => {
          if (row) openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const control = (name: string): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={field}
        id={id}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={(next) => setValues({ [name]: next })}
        head={values}
        refs={refs}
        invalid={Boolean(error)}
        describedBy={error ? `${id}-error` : undefined}
        clearable={name === 'remarks'}
        oneLine={name === 'remarks'}
        clamp={1}
        className='w-full min-w-0'
      />
    );
  };
  const cell = (name: string, required = false): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <div className='min-w-0 [&>*]:max-w-full'>{control(name)}</div>
      </DocField>
    ) : null;
  const dateCell = (
    name: 'transactionDate' | 'scheduleDate',
    required: boolean,
  ): ReactElement | null =>
    byName.has(name) ? (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DatePicker
          id={fieldId(idPrefix, name)}
          label={label(name)}
          value={values[name] ?? ''}
          onChange={(next) => setValues({ [name]: next })}
          clearable={false}
          className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
        />
      </DocField>
    ) : null;

  const headFacts: DocMetaItem[] = [
    {
      key: 'purpose',
      label: label('purpose'),
      value: t(`purchasingDocs.options.purpose.${purpose}`),
    },
    {
      key: 'needed',
      label: label('scheduleDate'),
      value: dayText(values.scheduleDate ?? ''),
    },
    ...(!noStock && values.setWarehouse
      ? [
          {
            key: 'warehouse',
            label: label('setWarehouse'),
            value: warehouses.name(values.setWarehouse),
          },
        ]
      : []),
  ];

  const top = live ? (
    <div data-slot='purchase-request-fields' className={BAND_FRAME}>
      <div className={cn(BAND_ROW, PHONE_PAIRS)}>
        {/* Kho off: only a request to buy, so there is nothing to choose. */}
        {noStock ? null : cell('purpose', true)}
        {dateCell('scheduleDate', true)}
        {!noStock && purpose === 'transfer'
          ? cell('setFromWarehouse', true)
          : null}
        {noStock
          ? null
          : cell('setWarehouse', purpose !== 'purchase' && needsWarehouse)}
      </div>
    </div>
  ) : (
    <div data-slot='purchase-request-fields' className='min-w-0'>
      <DocView facts meta={headFacts} />
    </div>
  );

  const dateRow = byName.has('transactionDate') ? (
    <OptionalRow
      name='transactionDate'
      label={label('transactionDate')}
      hint={t('purchasingScreens.request.dateHint')}
      value={values.transactionDate ? dayText(values.transactionDate) : ''}
      error={problems.transactionDate}
      control={
        <DatePicker
          id={fieldId(idPrefix, 'transactionDate')}
          label={label('transactionDate')}
          value={values.transactionDate ?? ''}
          onChange={(next) => setValues({ transactionDate: next })}
          clearable={false}
          className='w-full min-w-0'
        />
      }
    />
  ) : null;

  const other = live ? (
    <PropertyGroup title={t('purchasingScreens.request.other')}>
      {dateRow}
      <OptionalRow
        name='remarks'
        label={label('remarks')}
        hint={t('purchasingScreens.request.remarksHint')}
        value={values.remarks ?? ''}
        error={problems.remarks}
        control={control('remarks')}
      />
    </PropertyGroup>
  ) : values.remarks ? (
    <PropertyGroup title={t('purchasingScreens.request.other')}>
      <ReadRow label={label('remarks')} long>
        {values.remarks}
      </ReadRow>
    </PropertyGroup>
  ) : null;

  const lines = (
    <div data-slot='purchase-request-lines' className='grid min-w-0 gap-4'>
      <DocLines<LineDraft & { readonly id: string }>
        mode={live ? 'edit' : 'view'}
        rows={items.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        renderCell={(row, column, index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <div
              className={cn(CARD_NAME, row.values.itemCode && '[&_svg]:hidden')}
            >
              {itemCell(row, index, idOf(index, 'item'))}
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'item' || column.key === 'supplier'
                  ? 'min-w-0'
                  : 'flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11',
                !live && column.key === 'item' && 'pt-1.5 pointer-coarse:pt-3',
              )}
            >
              {renderCell(row, column, index)}
            </div>
          )
        }
        cardBody={(row, index) => (live ? editCard(row, index) : undefined)}
        renderDetails={(row, index) => details(row, index)}
        cellDeps={[
          t,
          i18n.language,
          refs,
          live,
          stock,
          values.setFromWarehouse,
          problems,
          purpose,
          warehouses.rows,
          uoms.rows,
          values.scheduleDate,
          values.setWarehouse,
        ]}
        addLabel={live ? t('purchasingScreens.addLine') : undefined}
        onAdd={live ? addRow : undefined}
        onRemove={live ? (row) => removeRow(row.id) : undefined}
        openControl={openRow}
        rowLabel={(_row, index) =>
          t('purchasingScreens.rowLabel', { number: index + 1 })
        }
        rowTitle={(row) => itemName(row)}
      />
    </div>
  );

  // The short version: the shared frame of the short forms (mb-moi-yeu-cau-vat-tu).
  if (short) {
    const order = [
      'item',
      'qty',
      'uom',
      'stock',
      'supplier',
      'fromWarehouse',
      'warehouse',
      'scheduleDate',
      'project',
      'costCenter',
      'expenseAccount',
    ];
    const widths: Readonly<Record<string, string>> = {
      // A tablet squeezes a figure column down to its empty box: nothing typed could be seen.
      qty: 'minmax(5rem,var(--col-qty,96px))',
      uom: SHORT_WIDTH.uom,
      stock: SHORT_WIDTH.stock,
      supplier: SHORT_WIDTH.own,
      fromWarehouse: SHORT_WIDTH.own,
      warehouse: SHORT_WIDTH.own,
      scheduleDate: SHORT_WIDTH.own,
      project: SHORT_WIDTH.own,
      costCenter: SHORT_WIDTH.own,
      expenseAccount: SHORT_WIDTH.own,
    };
    const framedColumns = order.flatMap((key): DocLineColumn[] => {
      const column = columns.find((one) => one.key === key);
      if (!column) return [];
      return [
        {
          ...column,
          width: widths[key] ?? column.width,
          // While every line is needed on the day of the request, its own-day column waits in "Column settings".
          ...(key === 'scheduleDate' &&
          !phone &&
          !items.some(
            (row) =>
              row.values.scheduleDate &&
              row.values.scheduleDate !== values.scheduleDate,
          )
            ? { defaultHidden: true, quietWhenHidden: true }
            : {}),
          ...(key === 'scheduleDate'
            ? { header: t('shortForms.request.ownDate') }
            : key === 'stock'
              ? purpose === 'transfer'
                ? {
                    header: t('shortForms.request.sourceStock'),
                    width: SHORT_WIDTH.stockAfter,
                  }
                : { header: t('shortForms.request.onHand') }
              : key === 'fromWarehouse'
                ? { header: t('shortForms.request.ownSource') }
                : key === 'warehouse' && purpose === 'transfer'
                  ? { header: t('shortForms.request.ownTarget') }
                  : {}),
        },
      ];
    });
    const fact = (
      name: string,
      required: boolean,
      node: ReactNode,
      secondary = false,
    ): ReactElement | null =>
      byName.has(name) ? (
        <ShortFact
          name={name}
          label={label(name)}
          required={required}
          error={problems[name]}
          htmlFor={fieldId(idPrefix, name)}
          secondary={secondary}
        >
          {node}
        </ShortFact>
      ) : null;
    const date = (name: string): ReactElement => (
      <DatePicker
        typable
        id={fieldId(idPrefix, name)}
        label={label(name)}
        value={values[name] ?? ''}
        onChange={(next) => setValues({ [name]: next })}
        clearable={false}
        className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
      />
    );
    /** "Tồn 320 còn 170": what the source warehouse holds and keeps once this line is moved out. */
    const leftCell = (row: LineDraft): ReactNode => {
      const found = factOf(row);
      if (!found) return null;
      const held =
        found.stockQty / (numberOf(row.values.conversionFactor) || 1);
      const rest = held - numberOf(row.values.qty);
      const share = held > 0 ? Math.max(0, Math.min(1, rest / held)) : 0;
      return (
        <span className='flex w-full min-w-0 flex-col gap-1 tabular-nums'>
          <span className='flex justify-between gap-2 text-13'>
            <span className='text-muted-foreground'>
              {t('shortForms.request.held', { qty: figure(held) })}
            </span>
            {numberOf(row.values.qty) > 0 ? (
              <b
                className={
                  rest < 0 ? 'text-destructive' : 'text-tone-green-foreground'
                }
              >
                {t(
                  rest < 0
                    ? 'shortForms.request.lacks'
                    : 'shortForms.request.stays',
                  { qty: figure(Math.abs(rest)) },
                )}
              </b>
            ) : null}
          </span>
          <span
            aria-hidden
            className={cn(
              'h-2 overflow-hidden rounded-full',
              rest < 0 ? 'bg-destructive' : 'bg-tone-green-surface',
            )}
          >
            <span
              className='block h-full rounded-full bg-tone-green-foreground'
              style={{ width: `${share * 100}%` }}
            />
          </span>
        </span>
      );
    };
    const purposeIcon = {
      purchase: <ShoppingCart aria-hidden />,
      transfer: <Truck aria-hidden />,
      issue: <Upload aria-hidden />,
    };
    return (
      <ShortForm
        className='short-buy-request'
        strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
        left={
          <>
            {/* Kho off: only a request to buy, so there is nothing to choose. */}
            {noStock ? null : (
              <div data-doc-field='purpose'>
                <ShortChoices
                  stacked
                  required
                  label={label('purpose')}
                  value={purpose}
                  onChange={(next) => setValues({ purpose: next })}
                  options={(byName.get('purpose')?.options ?? []).map(
                    (option) => ({
                      value: option.value,
                      label: t(option.title),
                      hint: t(`shortForms.request.hints.${option.value}`),
                      icon: purposeIcon[
                        option.value as keyof typeof purposeIcon
                      ],
                    }),
                  )}
                />
              </div>
            )}
            <ShortFacts>
              {fact('scheduleDate', true, date('scheduleDate'))}
              {!noStock && purpose === 'transfer'
                ? fact('setFromWarehouse', true, control('setFromWarehouse'))
                : null}
              {noStock
                ? null
                : fact(
                    'setWarehouse',
                    purpose !== 'purchase' && needsWarehouse,
                    control('setWarehouse'),
                  )}
              {fact(
                'remarks',
                false,
                <Input
                  id={fieldId(idPrefix, 'remarks')}
                  value={values.remarks ?? ''}
                  onChange={(event) =>
                    setValues({ remarks: event.target.value })
                  }
                  placeholder={t('shortForms.request.remarksHint')}
                />,
              )}
              {fact('transactionDate', false, date('transactionDate'), true)}
              <ShortMore
                summary={
                  values.transactionDate
                    ? dayText(values.transactionDate)
                    : undefined
                }
              />
            </ShortFacts>
          </>
        }
        bar={
          bar ? (
            <DocBar
              shortcuts={!bar.pageSaves}
              errors={errors.length}
              onDiscard={bar.onDiscard}
              discardOnPhone
              send={bar.send}
              sendInline
              busy={bar.busy}
              primary={{
                label: t('purchasingScreens.saveDraft'),
                shortcut: 'Ctrl S',
                onSelect: bar.onSave,
              }}
            />
          ) : null
        }
      >
        <ShortToolbar
          title={t(
            purpose === 'transfer'
              ? 'shortForms.frame.transferItems'
              : 'shortForms.frame.requestItems',
          )}
          count={t('shortForms.frame.items', {
            count: items.filter((row) => row.values.itemCode).length,
          })}
        />
        <ShortTable>
          <DocLines<LineDraft & { readonly id: string }>
            mode='edit'
            short
            shortCardColumns={['qty']}
            shortCardUnitPick
            // A closed line of a phone (mock mb-moi-dt-mua): who it is bought from under the name, the stock beside the box.
            cardSub={(row) => {
              const name = buying
                ? refs?.supplier?.[row.values.supplier ?? '']?.name
                : undefined;
              if (name) return { text: String(name) };
              return buying && row.values.itemCode
                ? { text: t('shortForms.request.latestSupplier') }
                : null;
            }}
            cardLead={(row) => {
              const found = factOf(row);
              if (!found) return null;
              const factor = numberOf(row.values.conversionFactor) || 1;
              const words = [
                t('shortForms.request.held', {
                  qty: figure(found.stockQty / factor),
                }),
                (found.incomingQty ?? 0) > 0
                  ? t('purchasingScreens.order.incoming', {
                      qty: figure((found.incomingQty ?? 0) / factor),
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(', ');
              return (
                words.charAt(0).toLocaleLowerCase(i18n.language) +
                words.slice(1)
              );
            }}
            tableId='purchasing.requestLines'
            rows={items.map((row) => ({ ...row, id: row.key }))}
            columns={framedColumns}
            renderCell={(row, column, index) =>
              column.key === 'item' ? (
                <ShortItem
                  itemCode={row.values.itemCode ?? ''}
                  title={itemName(row)}
                  description={
                    row.values.description === itemName(row)
                      ? ''
                      : row.values.description
                  }
                  descriptionLabel={t('purchasingScreens.details.description')}
                  onDescription={
                    lineField('description')
                      ? (next) =>
                          patchRow(row.key, (held) => ({
                            ...held,
                            description: next,
                          }))
                      : undefined
                  }
                >
                  {itemCell(row, index, idOf(index, 'item'))}
                </ShortItem>
              ) : column.key === 'stock' && purpose === 'transfer' ? (
                leftCell(row)
              ) : (
                renderCell(row, column, index)
              )
            }
            enterFlow={{
              item: 'item',
              stops: ['qty'],
              picked: (row) => row.values.itemCode ?? '',
            }}
            addHint={t('shortForms.enterHint')}
            cellDeps={[
              t,
              i18n.language,
              refs,
              stock,
              values.setFromWarehouse,
              problems,
              purpose,
              warehouses.rows,
              uoms.rows,
              values.scheduleDate,
              values.setWarehouse,
            ]}
            addLabel={t('purchasingScreens.addLine')}
            onAdd={addRow}
            onDuplicate={(row) => duplicateRow(row.id)}
            onRemove={(row) => removeRow(row.id)}
            openControl={openRow}
            rowLabel={(_row, index) =>
              t('purchasingScreens.rowLabel', { number: index + 1 })
            }
            rowTitle={(row) => itemName(row)}
          />
        </ShortTable>
      </ShortForm>
    );
  }

  return (
    <DocumentFrame
      summary={[
        t(`purchasingDocs.options.purpose.${purpose}`),
        values.scheduleDate ? dayText(values.scheduleDate) : '',
      ].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      totals={other}
      totalsWide
      placement='page'
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            send={bar.send}
            busy={bar.busy}
            summary={
              items.length > 0
                ? t('purchasingScreens.lineCount', { count: items.length })
                : undefined
            }
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
