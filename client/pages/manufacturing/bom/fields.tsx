import { Info } from 'lucide-react';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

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
  focusDocField,
  useOpenRowControl,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
import { Switch } from '#components/ui/switch';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useFeatureOff } from '#lib/features';

import { useNoMoney } from '../price-group.js';
import { BomShortForm } from './short.js';
import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { RecordRefLink } from '#components/record-ref-link';
import { OperationLines } from '../operation-lines.js';
import { BOM_KEY } from './model.js';
import { SameItemNote } from './same-item-note.js';

/** A line's name on a phone card: bold, and without the picker's own arrow beside the card's. */
const CARD_NAME =
  'min-w-0 font-semibold [&_[data-slot=catalog-picker]]:px-0 [&_[data-slot=catalog-picker]]:font-semibold';

/** One row of the "Dùng" block: label left, value right, on one line while the column allows it. */
function UsedRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='used-row'
      className='flex min-w-0 items-baseline justify-between gap-3 text-[13px]'
    >
      <span className='shrink-0 text-muted-foreground'>{label}</span>
      <span className='min-w-0 text-right font-medium break-words text-foreground'>
        {children}
      </span>
    </div>
  );
}

/** `all`: the new BOM's one page, the operations below the materials once the BOM has operations. */
export type BomPart = 'materials' | 'operations' | 'all';

export interface BomFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the BOM is read only (approved, cancelled, or a viewer without the right to edit). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** The tab: the head and the materials, or the operations. */
  readonly part: BomPart;
  /** The BOM is saved: only then are the cost figures the server's. */
  readonly saved?: boolean;
  /** An approved BOM: when and by whom (the side column "Dùng"). */
  readonly approval?: { readonly at: string; readonly by: string };
  /** "Lệnh đang làm" and "Lệnh đã xong tháng này" of an approved BOM; left out when the person may not see work orders. */
  readonly usage?: { readonly open: number; readonly doneThisMonth: number };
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

/** What a person's choice brings with it: the item's unit on the head and on a material row, a station's default for an operation. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useBomDraft(
  draft: CatalogDraft,
  onChange: ((next: CatalogDraft) => void) | undefined,
) {
  const record = useRecordReader();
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
  const rows = (line: string): readonly LineDraft[] =>
    nowRef.current.lines[line] ?? [];
  const setRows = (line: string, next: readonly LineDraft[]): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, [line]: next } }));
  const patchRow = (
    line: string,
    key: string,
    change: (held: LineDraft['values']) => LineDraft['values'],
  ): void =>
    setRows(
      line,
      rows(line).map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  const pickProduct = (id: string): void => {
    setValues({ itemId: id, itemName: '', uomId: '' });
    if (!id) return;
    void record('item', id).then((found) => {
      if (!found || nowRef.current.values.itemId !== id) return;
      setValues({ itemName: textOf(found.name), uomId: textOf(found.uom) });
    });
  };
  const pickMaterial = (key: string, id: string): void => {
    patchRow('items', key, () => ({ itemId: id }));
    if (!id) return;
    void record('item', id).then((found) => {
      if (!found) return;
      const stockUom = textOf(found.uom);
      patchRow('items', key, (held) =>
        held.itemId !== id
          ? held
          : {
              ...held,
              itemName: textOf(found.name),
              uomId: stockUom,
              stockUomId: stockUom,
              conversionFactor: '1',
            },
      );
    });
  };
  /** The rows of a routing as a BOM's operations (bom.js 742-751: choosing the routing again replaces them). */
  const fillFromRouting = (id: string): void => {
    void record('routing', id).then((found) => {
      const taken = (found?.lines as { operations?: unknown } | undefined)
        ?.operations;
      if (
        !Array.isArray(taken) ||
        nowRef.current.values.routingId !== id ||
        nowRef.current.values.withOperations !== 'true'
      )
        return;
      setRows(
        'operations',
        taken.map((row: Record<string, unknown>, index: number) => ({
          key: newLineKey(index),
          values: {
            sequence: textOf(row.sequence) || String(index + 1),
            previousSteps: textOf(row.previousSteps),
            operationId: textOf(row.operationId),
            workstationId: textOf(row.workstationId),
            timeInMins: textOf(row.timeInMins),
            hourRate: textOf(row.hourRate),
            operatingCost: textOf(row.operatingCost),
          },
        })),
      );
    });
  };
  const pickRouting = (id: string): void => {
    setValues({ routingId: id });
    if (id) fillFromRouting(id);
  };
  /** bom.js 297: a BOM that gets operations, with a routing and no rows yet, takes the routing's rows. */
  const setWithOperations = (on: boolean): void => {
    setValues({ withOperations: String(on) });
    const routing = nowRef.current.values.routingId;
    if (on && routing && !rows('operations').length) fillFromRouting(routing);
  };
  return {
    setValues,
    patchRow,
    pickProduct,
    pickMaterial,
    pickRouting,
    setWithOperations,
    setOperations: (next: readonly LineDraft[]): void =>
      setRows('operations', next),
    addRow: (): void =>
      setRows('items', [
        ...rows('items'),
        { key: newLineKey(rows('items').length), values: {} },
      ]),
    removeRow: (key: string): void =>
      setRows(
        'items',
        rows('items').filter((row) => row.key !== key),
      ),
  };
}

/**
 * Định mức being written or read (mockups/san-xuat/bom.html): the head and the materials in one tab, the operations in
 * the other, the cost in the frame's right column. Money (the rate and amount of a row, the cost) shows with Kế toán on only.
 */
export function BomFields(props: BomFieldsProps): ReactElement {
  // A project of short forms writes a BOM in the shared short frame, operations included.
  const short = useFeatureOff('fullEntry');
  const { onChange, part } = props;
  if (short && onChange && part !== 'operations')
    return <BomShortForm {...props} onChange={onChange} />;
  return <BomFullFields {...props} />;
}

function BomFullFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  part,
  saved = false,
  approval,
  usage,
  bar,
}: BomFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noStock = useFeatureOff('stock');
  const noAccounting = useNoMoney(description, 'rawMaterialCost');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const live = Boolean(onChange);
  const {
    setValues,
    patchRow,
    pickProduct,
    pickMaterial,
    pickRouting,
    setWithOperations,
    setOperations,
    addRow,
    removeRow,
  } = useBomDraft(draft, onChange);
  const values = draft.values;
  const withOperations = values.withOperations === 'true';
  // bom.py:829-839: with the switch of Thiết lập sản xuất off, a BOM cannot be given operations (one that has them keeps them).
  const settings = useErpSettings('manufacturing');
  const operationsOff =
    settings !== undefined &&
    settings.enableOperationsAndJobCards !== true &&
    !withOperations;
  const shortEntry = useFeatureOff('fullEntry');
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const operations = useMemo(() => draft.lines.operations ?? [], [draft.lines]);
  const figure = (value: number | string): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1e6) / 1e6),
      i18n.language,
    );
  const money = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value))), i18n.language);
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.bom.${key}`, options);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFieldsOf = (line: string): readonly DescribedField[] =>
    description.lines.find((entry) => entry.key === line)?.fields ?? [];
  const lineField = (line: string, name: string): DescribedField | undefined =>
    lineFieldsOf(line).find((field) => field.name === name);
  const fieldTitle = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const errorOf = (line: string, index: number, name: string) =>
    problems[`lines.${line}.${index}.${name}`];
  const named = (
    catalog: string,
    id: string | undefined,
    fallback = '',
  ): string =>
    textOf(
      (
        refs as Record<string, Record<string, { name?: unknown }>> | undefined
      )?.[catalog]?.[id ?? '']?.name ?? fallback,
    );
  const idOf = (line: string, index: number, key: string): string =>
    fieldId(idPrefix, `${line}-${index}-${key}`);

  const picker = (
    line: string,
    row: LineDraft,
    index: number,
    name: string,
    onPick: (id: string) => void,
    placeholder: string,
    clearable = false,
  ): ReactNode => {
    const field = lineField(line, name);
    if (!field) return null;
    const id = idOf(line, index, name);
    return (
      <DocControl
        docType={BOM_KEY}
        field={field}
        line={line}
        id={id}
        label={t(field.title)}
        value={row.values[name] ?? ''}
        onChange={onPick}
        head={row.values}
        refs={refs}
        invalid={Boolean(errorOf(line, index, name))}
        clearable={clearable}
        bare
        placeholder={placeholder}
      />
    );
  };
  const numberCell = (
    line: string,
    row: LineDraft,
    index: number,
    name: string,
    label: string,
  ): ReactNode =>
    live ? (
      <NumberCell
        id={idOf(line, index, name)}
        value={row.values[name] ?? ''}
        onChange={(next) =>
          patchRow(line, row.key, (held) => ({ ...held, [name]: next }))
        }
        unit='number'
        label={label}
        invalid={Boolean(errorOf(line, index, name))}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    ) : (
      <span className='tabular-nums'>{figure(row.values[name] ?? 0)}</span>
    );
  const shown = (value: string | undefined): ReactNode => (
    <span className='tabular-nums'>{money(value ?? 0)}</span>
  );

  // Materials -----------------------------------------------------------------------------------------------------
  const materialColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('columns.material'),
      role: 'name',
      width: 'minmax(10.5rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: text('columns.qty'),
      role: 'quantity',
      width: live ? '6rem' : '5.5rem',
      required: true,
      card: 'pair',
      // A read card says the amount in words beside the name ("510 tờ"), as the mock does.
      cardHidden: !live,
    },
    {
      key: 'uom',
      header: text('columns.uom'),
      role: 'text',
      width: 'minmax(6rem,max-content)',
      card: 'pair',
      cardHidden: !live,
    },
    ...(noAccounting
      ? []
      : [
          {
            key: 'rate',
            header: text('columns.rate'),
            role: 'rate' as const,
            width: 'minmax(5rem,9rem)',
            card: 'pair' as const,
          },
          {
            key: 'amount',
            header: text('columns.amount'),
            role: 'amount' as const,
            width: 'minmax(5.5rem,10rem)',
            card: 'pair' as const,
          },
        ]),
  ];
  const materialCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <SameItemNote
            same={Boolean(values.itemId) && row.values.itemId === values.itemId}
          >
            {live ? (
              picker(
                'items',
                row,
                index,
                'itemId',
                (next) => pickMaterial(row.key, next),
                text('pickMaterial'),
              )
            ) : (
              <span className='break-words'>
                {named('item', row.values.itemId, row.values.itemName)}
              </span>
            )}
          </SameItemNote>
        );
      case 'qty':
        return numberCell('items', row, index, 'qty', text('columns.qty'));
      case 'uom':
        return <span>{uoms.name(row.values.uomId)}</span>;
      case 'rate':
        return shown(row.values.rate);
      case 'amount':
        return shown(row.values.amount);
      default:
        return null;
    }
  };
  const materialDetails = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    if (noStock) return found;
    const field = lineField('items', 'sourceWarehouseId');
    if (!field) return found;
    const label = text('columns.warehouse');
    if (!live) {
      const name = named('warehouse', row.values.sourceWarehouseId);
      if (name)
        found.push({ key: 'warehouse', label, kind: 'info', value: name });
      return found;
    }
    const id = idOf('items', index, 'sourceWarehouseId');
    found.push({
      key: 'warehouse',
      label,
      kind: 'edit',
      group: text('parts.materials'),
      node: (
        <DocField
          label={label}
          error={errorOf('items', index, 'sourceWarehouseId')}
          htmlFor={id}
        >
          <DocControl
            docType={BOM_KEY}
            field={field}
            line='items'
            id={id}
            label={label}
            value={row.values.sourceWarehouseId ?? ''}
            onChange={(next) =>
              patchRow('items', row.key, (held) => ({
                ...held,
                sourceWarehouseId: next,
              }))
            }
            head={row.values}
            refs={refs}
            clearable
          />
        </DocField>
      ),
    });
    return found;
  };

  // Errors ---------------------------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.(items|operations)\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const rows = line[1] === 'items' ? items : operations;
      const row = rows[Number(line[2])];
      const field = lineField(line[1], line[3]);
      return {
        field: row?.key ?? path,
        label: text('rowError', {
          row: Number(line[2]) + 1,
          field: field ? t(field.title) : line[3],
          message,
        }),
        reveal: () => {
          if (row) openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? fieldTitle(path) : path}: ${message}`,
    };
  });

  // Head -----------------------------------------------------------------------------------------------------------
  const unit = uoms.name(values.uomId);
  const lossPercent = numberOf(values.processLossPercentage);
  const good =
    numberOf(values.quantity) - numberOf(values.processLossQty) > 0
      ? numberOf(values.quantity) - numberOf(values.processLossQty)
      : numberOf(values.quantity) || 1;
  const headFacts: DocMetaItem[] = [
    {
      key: 'item',
      label: text('head.item'),
      value: values.itemId ? (
        <RecordRefLink
          to={`/stock/items/${encodeURIComponent(values.itemId)}`}
          number={named('item', values.itemId, values.itemName)}
          fallback={text('head.item')}
        />
      ) : (
        named('item', values.itemId, values.itemName)
      ),
    },
    {
      key: 'quantity',
      label: text('head.quantity'),
      value: `${figure(values.quantity ?? 0)} ${unit}`.trim(),
    },
    ...(withOperations && values.routingId
      ? [
          {
            key: 'routing',
            label: fieldTitle('routingId'),
            value: named('routing', values.routingId),
          },
        ]
      : []),
    ...(lossPercent > 0
      ? [
          {
            key: 'loss',
            label: text('head.loss'),
            value: text('head.lossLine', {
              percent: figure(lossPercent),
              good: figure(good),
              uom: unit,
            }),
          },
        ]
      : []),
  ];
  const itemField = byName.get('itemId');
  const switchRow = (
    name: 'withOperations' | 'isDefault',
    label: string,
    hint?: string,
    disabled = false,
  ): ReactElement => (
    <label
      data-doc-field={name}
      className='flex min-h-8 items-start gap-2 text-sm pointer-coarse:min-h-11'
    >
      <Switch
        checked={values[name] === 'true'}
        onCheckedChange={(next) =>
          name === 'withOperations'
            ? setWithOperations(next)
            : setValues({ [name]: String(next) })
        }
        disabled={disabled}
        className='mt-0.5'
      />
      <span className='min-w-0'>
        <span className='block'>{label}</span>
        {hint ? (
          <span className='block text-12 text-muted-foreground'>{hint}</span>
        ) : null}
      </span>
    </label>
  );
  const top =
    part === 'operations' ? undefined : live ? (
      <div data-slot='bom-fields' className={BAND_FRAME}>
        <div
          className={cn(
            BAND_ROW,
            '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=itemId]]:col-span-2',
          )}
        >
          {itemField ? (
            <DocField
              name='itemId'
              label={text('head.item')}
              required
              error={problems.itemId}
              htmlFor={fieldId(idPrefix, 'itemId')}
            >
              <DocControl
                docType={BOM_KEY}
                field={itemField}
                id={fieldId(idPrefix, 'itemId')}
                label={text('head.item')}
                value={values.itemId ?? ''}
                onChange={pickProduct}
                head={values}
                refs={refs}
                invalid={Boolean(problems.itemId)}
                clearable={false}
                clamp={1}
                placeholder={text('head.pickItem')}
                className='w-full min-w-0'
              />
            </DocField>
          ) : null}
          <DocField
            name='quantity'
            label={text('head.quantity')}
            required
            error={problems.quantity}
            htmlFor={fieldId(idPrefix, 'quantity')}
          >
            <span className='flex items-center gap-2'>
              <NumberCell
                id={fieldId(idPrefix, 'quantity')}
                value={values.quantity ?? ''}
                onChange={(next) => setValues({ quantity: next })}
                unit='number'
                label={text('head.quantity')}
                invalid={Boolean(problems.quantity)}
                className='w-full min-w-0 pointer-coarse:h-11'
              />
              <span className='shrink-0 text-sm text-muted-foreground'>
                {unit}
              </span>
            </span>
          </DocField>
          <DocField
            name='processLossPercentage'
            label={fieldTitle('processLossPercentage')}
            error={problems.processLossPercentage}
            htmlFor={fieldId(idPrefix, 'processLossPercentage')}
          >
            <NumberCell
              id={fieldId(idPrefix, 'processLossPercentage')}
              value={values.processLossPercentage ?? ''}
              onChange={(next) => setValues({ processLossPercentage: next })}
              unit='number'
              label={fieldTitle('processLossPercentage')}
              invalid={Boolean(problems.processLossPercentage)}
              className='w-full min-w-0 pointer-coarse:h-11'
            />
          </DocField>
        </div>
        <div className='mt-3 grid gap-2'>
          {/* A project that asks for the least shows no switch nobody can turn on. */}
          {operationsOff && shortEntry
            ? null
            : switchRow(
                'withOperations',
                text('withOperations'),
                operationsOff
                  ? text('operationsOffNote')
                  : text('withOperationsHint'),
                operationsOff,
              )}
          {withOperations && byName.get('routingId') ? (
            <DocField
              name='routingId'
              label={fieldTitle('routingId')}
              error={problems.routingId}
              htmlFor={fieldId(idPrefix, 'routingId')}
            >
              <DocControl
                docType={BOM_KEY}
                field={byName.get('routingId')!}
                id={fieldId(idPrefix, 'routingId')}
                label={fieldTitle('routingId')}
                value={values.routingId ?? ''}
                onChange={pickRouting}
                head={values}
                refs={refs}
                invalid={Boolean(problems.routingId)}
                clearable
                clamp={1}
                placeholder={text('pickRouting')}
                className='w-full min-w-0 sm:max-w-80'
              />
            </DocField>
          ) : null}
          {switchRow('isDefault', text('isDefault'))}
        </div>
      </div>
    ) : (
      <div data-slot='bom-fields' className='min-w-0'>
        <DocView facts meta={headFacts} />
      </div>
    );

  // The cost, in the right column; the server's figures once the BOM is saved ---------------------------------
  const cost =
    noAccounting || !saved ? null : (
      <PropertyGroup title={text('cost.title')}>
        <ReadRow label={text('cost.materials')}>
          {money(values.rawMaterialCost ?? 0)}
        </ReadRow>
        {withOperations ? (
          <ReadRow label={text('cost.processing')}>
            {money(values.operatingCost ?? 0)}
          </ReadRow>
        ) : null}
        <ReadRow label={text('cost.perUnit', { uom: unit })}>
          <strong className='text-base'>
            {money(numberOf(values.totalCost) / good)}
          </strong>
        </ReadRow>
        <p className='text-12 text-muted-foreground'>
          {text('cost.note', { good: figure(good), uom: unit })}
        </p>
      </PropertyGroup>
    );
  const other =
    part !== 'operations' ? (
      live ? (
        <PropertyGroup title={text('other')}>
          <DocField
            name='description'
            label={fieldTitle('description')}
            error={problems.description}
            htmlFor={fieldId(idPrefix, 'description')}
          >
            {byName.get('description') ? (
              <DocControl
                docType={BOM_KEY}
                field={byName.get('description')!}
                id={fieldId(idPrefix, 'description')}
                label={fieldTitle('description')}
                value={values.description ?? ''}
                onChange={(next) => setValues({ description: next })}
                head={values}
                refs={refs}
                clearable
                oneLine
                clamp={1}
                placeholder={text('remarksHint')}
                className='w-full min-w-0'
              />
            ) : null}
          </DocField>
        </PropertyGroup>
      ) : values.description ? (
        <PropertyGroup title={text('other')}>
          <ReadRow label={fieldTitle('description')} long>
            {values.description}
          </ReadRow>
        </PropertyGroup>
      ) : null
    ) : null;
  const used = approval?.at ? (
    <PropertyGroup title={text('used.title')}>
      {/* One row each: the label left, the value right. ReadRow stacks a string over 22 characters under its label, so these
          rows are laid out here, and the value wraps by itself only when the column is really too narrow. */}
      <UsedRow label={text('used.approved')}>
        {[
          new Date(approval.at).toLocaleDateString(i18n.language, {
            timeZone: 'Asia/Ho_Chi_Minh',
          }),
          approval.by,
        ]
          .filter(Boolean)
          .join(', ')}
      </UsedRow>
      {usage ? (
        <>
          <UsedRow label={text('used.open')}>
            <span className='tabular-nums'>{usage.open}</span>
          </UsedRow>
          <UsedRow label={text('used.doneMonth')}>
            <span className='tabular-nums'>{usage.doneThisMonth}</span>
          </UsedRow>
        </>
      ) : null}
    </PropertyGroup>
  ) : null;
  const totals = (
    <>
      {cost}
      {used}
      {other}
    </>
  );

  // The tables -----------------------------------------------------------------------------------------------------
  const materialSum = (column: DocLineColumn): ReactNode =>
    column.key === 'item' ? (
      text('columns.total')
    ) : column.key === 'amount' ? (
      <span className='tabular-nums'>
        {money(
          items.reduce((sum, row) => sum + numberOf(row.values.amount), 0),
        )}
      </span>
    ) : null;
  const materialsTable = (
    <div data-slot='bom-materials' className='min-w-0'>
      <DocLines<LineDraft & { readonly id: string }>
        mode={live ? 'edit' : 'view'}
        tableId={`documents.${BOM_KEY}.items`}
        rows={items.map((row) => ({ ...row, id: row.key }))}
        columns={materialColumns}
        // A read card of the phone (mock bom-mo-kt-390): the name and the amount in the head, then the rate per unit on the
        // left and the money on the right. Without prices the head says it all (nothing is drawn under it).
        cardBody={
          live
            ? undefined
            : (row) =>
                noAccounting ? (
                  <span hidden />
                ) : (
                  <div className='flex items-baseline justify-between gap-3 text-13 text-muted-foreground tabular-nums'>
                    <span>
                      {shown(row.values.rate)} / {uoms.name(row.values.uomId)}
                    </span>
                    <span>{shown(row.values.amount)}</span>
                  </div>
                )
        }
        renderCell={(row, column, index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <div
              className={cn(
                CARD_NAME,
                row.values.itemId && '[&_svg]:hidden',
                !live && 'flex items-baseline justify-between gap-3',
              )}
            >
              {materialCell(row, column, index)}
              {!live ? (
                <span className='shrink-0 font-semibold tabular-nums'>
                  {`${figure(row.values.qty ?? 0)} ${uoms.name(row.values.uomId)}`.trim()}
                </span>
              ) : null}
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'item'
                  ? 'flex min-h-8 min-w-0 items-center pointer-coarse:min-h-11'
                  : 'flex min-h-8 w-full items-center justify-end pointer-coarse:min-h-11',
              )}
            >
              {materialCell(row, column, index)}
            </div>
          )
        }
        renderDetails={materialDetails}
        footer={
          live || items.length === 0 || noAccounting ? undefined : materialSum
        }
        cellDeps={[
          t,
          i18n.language,
          refs,
          live,
          problems,
          uoms.rows,
          noAccounting,
          values.itemId,
        ]}
        addLabel={live ? text('addMaterial') : undefined}
        onAdd={live ? addRow : undefined}
        onRemove={live ? (row) => removeRow(row.id) : undefined}
        openControl={openRow}
        rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
        rowTitle={(row) =>
          named('item', row.values.itemId, row.values.itemName)
        }
      />
    </div>
  );
  const operationsTable = (
    <OperationLines
      docType={BOM_KEY}
      lineFields={lineFieldsOf('operations')}
      rows={operations}
      onChange={onChange ? setOperations : undefined}
      problems={problems}
      refs={refs}
      idPrefix={idPrefix}
      tableId={`documents.${BOM_KEY}.operations`}
      noAccounting={noAccounting}
      openControl={openRow}
      perLabel={`${figure(values.quantity ?? 0)} ${unit}`.trim()}
    />
  );
  const lines =
    part === 'materials' ? (
      <div className='grid gap-3'>
        {!live && !withOperations ? (
          <p
            data-slot='bom-no-operations'
            className='flex items-start gap-3 rounded-lg border px-4 py-3 text-sm'
          >
            <Info className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
            <span className='min-w-0'>{text('noOperationsNote')}</span>
          </p>
        ) : null}
        {materialsTable}
      </div>
    ) : part === 'operations' ? (
      operationsTable
    ) : (
      <div className='grid gap-6'>
        {materialsTable}
        {withOperations ? (
          <section className='grid gap-2'>
            <h3 className='text-sm font-medium'>{text('parts.operations')}</h3>
            {operationsTable}
          </section>
        ) : null}
      </div>
    );

  return (
    <DocumentFrame
      summary={[named('item', values.itemId, values.itemName)].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      // Both tabs mount at once and draw into the same property column: only the first draws the cost. The cost and "Dùng" go
      // to the page's properties slot, which narrow stands under the body and before "Người" (mock bom-mo-kt-390), not above the tabs.
      after={part === 'operations' ? null : totals}
      totalsWide
      afterAside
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
                ? text('lineCount', { count: items.length })
                : undefined
            }
            primary={{
              label: text('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
