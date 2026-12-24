import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, ScanBarcode, Trash2, Warehouse, X, Lock } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from 'cn';

import { DocKindPicker } from '#components/document-form';
import type { CatalogRefs, DescribedField } from '#components/document-list';
import { FieldError, FormField } from '#components/overlay';
import { ScanCamera } from '#components/scan-camera';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { useManualNumber, hidesCode } from '#hooks/use-erp-settings';
import { useFeatureOff } from '#lib/features';
import { reorderNeed } from '../../../server/purchasing/reorder-need.js';
import { useMoneyUnit } from '../../hooks/use-money-unit.js';
import { NumberCell } from '../accounting/invoices/number-cell.js';
import { newLineKey } from '../purchasing/model.js';
import { useCatalogRows } from '../stock/catalog-rows.js';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogConfig,
  type CatalogKey,
} from './config.js';
import { CatalogFields, type CatalogFieldsProps } from './fields.js';
import { afterSet } from './form-derive.js';
import {
  formFields,
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
  formatAmount,
} from './form-model.js';
import { ChoiceField } from './inputs.js';
import {
  codeProblem,
  repeatsCode,
  withCode,
  withType,
} from './item-barcodes.js';
import { ITEM_UOMS_SPEC } from './line-specs.js';
import { LinkPicker } from './link-picker.js';
import { catalogModule } from './modules.js';
import { fieldId, useCatalogNoun } from './noun.js';
import { maxShown, withMax } from './reorder-values.js';

/**
 * The item form of a project of short forms (`fullEntry` off; chủ dự án 2026-12-22, storage/ui-workflow/qt-bo-o/mau-mat-hang-3):
 * what the item is on the left, its stock and its barcodes on the right, the group and the unit as buttons. It writes the same
 * draft as `CatalogFields`, and every field or line table it has no place for is drawn by `CatalogFields` under the left part,
 * so nothing a project switches on can go missing.
 */

const PLACED_FIELDS = [
  'name',
  'itemGroup',
  'itemType',
  'uom',
  'standardPrice',
  'code',
  'defaultWarehouse',
  'hasVariants',
  'hasBatchNo',
  'hasExpiryDate',
  'shelfLifeInDays',
  // Read by nothing: whether a receipt makes the batch is Thiết lập kho's "Tự tạo lô mới".
  'createNewBatch',
];
const PLACED_LINES = ['uoms', 'barcodes', 'itemReorders', 'variantAttributes'];

/** The units a workshop counts in, offered first on a project that has few items to learn them from. */
const COMMON_UNITS = ['cái', 'bộ', 'kg', 'l', 'lít', 'thùng', 'tấm'];

interface Option {
  readonly id: string;
  readonly name: string;
}

type Values = Readonly<Record<string, string>>;

export interface ItemShortFormProps extends Omit<
  CatalogFieldsProps,
  'onChange' | 'linesOnly' | 'linesExcept' | 'only'
> {
  readonly onChange: (draft: CatalogDraft) => void;
  /** The add dialog: the goods or service choice stands in its head, and the columns reach its edges. */
  readonly kindInHead?: boolean;
  /** The picture box, left of the name. */
  readonly photo?: ReactNode;
  /** A record's page keeps the barcodes in their own tab: `'only'` draws that tab, `'none'` the rest. */
  readonly barcodes?: 'only' | 'none';
}

export function ItemShortForm(props: ItemShortFormProps): ReactElement {
  const {
    place,
    config,
    description,
    draft,
    onChange,
    problems = {},
    refs,
    mode,
    idPrefix,
    autoFocus,
    recordId,
    kindInHead,
    photo,
    barcodes,
  } = props;
  const { t } = useTranslation();
  // A choice arrives after a request (a conversion factor): it builds on what the form holds by then.
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  });
  const commit = (changed: CatalogDraft): void => {
    // Any edit writes the maximum a row from before it shows, so the save keeps what the person sees.
    const held = changed.lines.itemReorders;
    const next = held
      ? {
          ...changed,
          lines: {
            ...changed.lines,
            itemReorders: held.map((row) => ({
              ...row,
              values: withMax(row.values),
            })),
          },
        }
      : changed;
    draftRef.current = next;
    onChange(next);
  };
  const byName = new Map(
    formFields(description).map((field) => [field.name, field]),
  );
  const lineOf = (key: string) =>
    description.lines.find((line) => line.key === key);
  const values = draft.values;
  const set = (name: string, value: string): void => {
    const held = draftRef.current;
    commit(
      afterSet(
        config,
        { ...held, values: { ...held.values, [name]: value } },
        name,
        { creating: mode === 'create' },
      ),
    );
  };
  const rowsOf = (key: string): readonly LineDraft[] => draft.lines[key] ?? [];
  const setRows = (key: string, rows: readonly LineDraft[]): void => {
    const held = draftRef.current;
    commit({ ...held, lines: { ...held.lines, [key]: rows } });
  };
  const patchRow = (
    key: string,
    rowKey: string,
    change: (held: Values) => Values,
  ): void =>
    setRows(
      key,
      (draftRef.current.lines[key] ?? []).map((row) =>
        row.key === rowKey ? { ...row, values: change(row.values) } : row,
      ),
    );
  const addRow = (key: string, start: Values = {}): void =>
    setRows(key, [
      ...(draftRef.current.lines[key] ?? []),
      { key: newLineKey(rowsOf(key).length), values: start },
    ]);
  // The button that removes a row leaves with it: the focus stays in the form, so its keys (Ctrl Enter) still answer.
  const formRef = useRef<HTMLDivElement | null>(null);
  const removeRow = (key: string, rowKey: string): void => {
    formRef.current?.focus({ preventScroll: true });
    setRows(
      key,
      (draftRef.current.lines[key] ?? []).filter((row) => row.key !== rowKey),
    );
  };

  const uoms = useCatalogRows('uom');
  const stockUom = values.uom ?? '';
  const stockUnit = uoms.name(stockUom);
  const goods = (values.itemType ?? 'goods') === 'goods';
  // "Là máy móc, thiết bị" (de-bai-noi-phan-he.md B1): one switch for the receipt that makes a card a unit.
  const assetStockOff = useFeatureOff('assetStock');
  const asksMachine = !assetStockOff && byName.has('isFixedAsset');
  const machine = values.isFixedAsset === 'true';
  const setMachine = (next: boolean): void => {
    const held = draftRef.current;
    const kind = next ? 'service' : 'goods';
    const changed = afterSet(
      config,
      { ...held, values: { ...held.values, itemType: kind } },
      'itemType',
      { creating: mode === 'create' },
    );
    commit({
      ...changed,
      values: { ...changed.values, isFixedAsset: next ? 'true' : 'false' },
    });
  };
  const error = (name: string): ReactNode => problems[name];
  const title = (field: DescribedField | undefined): string =>
    field ? t(field.title) : '';
  const common = {
    place,
    config,
    description,
    draft,
    onChange: commit,
    problems,
    refs,
    mode,
    idPrefix,
    recordId,
  };

  const rest = formFields(description)
    .map((field) => field.name)
    .filter(
      (name) =>
        !PLACED_FIELDS.includes(name) &&
        // Its own switch above, or nothing where a receipt makes no card.
        name !== 'isFixedAsset',
    );
  const restLines = description.lines
    .map((line) => line.key)
    .filter((key) => !PLACED_LINES.includes(key));
  const reorders = rowsOf('itemReorders');
  const stockShown =
    goods ||
    reorders.some((row) => !isBlankLine(row)) ||
    Boolean(values.defaultWarehouse);
  const attributeRows = rowsOf('variantAttributes');
  const variantsShown =
    values.hasVariants === 'true' ||
    Boolean(values.variantOf) ||
    attributeRows.some((row) => !isBlankLine(row));

  const barcodeTable = lineOf('barcodes') ? (
    <Barcodes
      rows={rowsOf('barcodes')}
      conversions={rowsOf('uoms')}
      stockUom={stockUom}
      uomName={uoms.name}
      fields={lineOf('barcodes')!.fields}
      problems={problems}
      idPrefix={idPrefix}
      recordId={recordId}
      onRows={(rows) => setRows('barcodes', rows)}
      latest={() => draftRef.current.lines.barcodes ?? []}
      wide={barcodes === 'only'}
    />
  ) : null;
  const barcodeBox = barcodeTable ? (
    <Card icon={ScanBarcode} title={t('shortForms.item.barcodes')}>
      {barcodeTable}
    </Card>
  ) : null;
  if (barcodes === 'only')
    // The tab's own heading is the tab: the box stands without a card around it.
    return (
      <div data-slot='item-short' className='@container/card'>
        {lineOf('barcodes') ? barcodeTable : null}
      </div>
    );

  return (
    <div
      data-slot='item-short'
      className='@container/item min-w-0'
      // Enter in a box of a line never saves the whole item.
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' &&
          !event.ctrlKey &&
          !event.metaKey &&
          event.target instanceof HTMLInputElement &&
          event.target.closest(
            '[data-field=uoms],[data-field=itemReorders],[data-field=variantAttributes]',
          )
        )
          event.preventDefault();
      }}
    >
      <div
        ref={formRef}
        tabIndex={-1}
        className={cn(
          'outline-none',
          'grid min-w-0 @min-[56rem]/item:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]',
          !kindInHead && 'gap-4',
        )}
      >
        <div
          className={cn(
            '@container/overlay grid min-w-0 content-start gap-4',
            kindInHead && 'px-4 py-4 sm:px-6',
          )}
        >
          {kindInHead || !byName.has('itemType') || machine ? null : (
            <ItemKindPicker
              field={byName.get('itemType')!}
              value={values.itemType ?? ''}
              onChange={(next) => set('itemType', next)}
            />
          )}
          <div className='flex min-w-0 items-start gap-4'>
            {photo}
            <div
              className={cn(
                'min-w-0 flex-1 [&_[data-field=name]]:col-span-full [&_input]:h-11 [&_input]:text-base md:[&_input]:text-base!',
                // Beside a 96px picture the name's box sits on the picture's foot, as the mock draws it.
                Boolean(photo) && 'pt-5',
              )}
            >
              <CatalogFields
                {...common}
                only={['name']}
                autoFocus={autoFocus}
              />
            </div>
          </div>
          {asksMachine ? (
            <label
              data-field='isFixedAsset'
              className='flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border p-3'
            >
              <span className='grid min-w-0'>
                <span className='font-medium'>
                  {t('shortForms.item.machine')}
                </span>
                <span className='text-13 text-muted-foreground'>
                  {t('shortForms.item.machineHint')}
                </span>
                {problems.isFixedAsset || problems.isStockItem ? (
                  <FieldError>
                    {problems.isFixedAsset ?? problems.isStockItem}
                  </FieldError>
                ) : null}
              </span>
              <Switch
                aria-label={t('shortForms.item.machine')}
                checked={machine}
                onCheckedChange={setMachine}
              />
            </label>
          ) : null}
          {byName.has('itemGroup') ? (
            <ChipField
              field={byName.get('itemGroup')!}
              target='itemGroup'
              id={fieldId(idPrefix, 'itemGroup')}
              value={values.itemGroup ?? ''}
              refName={refs?.itemGroup?.[values.itemGroup ?? '']?.name}
              limit={6}
              error={error('itemGroup')}
              onChange={(next) => set('itemGroup', next)}
            />
          ) : null}
          {byName.has('uom') ? (
            <ChipField
              field={byName.get('uom')!}
              target='uom'
              id={fieldId(idPrefix, 'uom')}
              value={stockUom}
              refName={refs?.uom?.[stockUom]?.name}
              limit={6}
              preferred={COMMON_UNITS}
              error={error('uom')}
              onChange={(next) => set('uom', next)}
            />
          ) : null}
          {lineOf('uoms') ? (
            <Conversions
              rows={rowsOf('uoms')}
              stockUom={stockUom}
              stockUnit={stockUnit}
              refs={refs}
              problems={problems}
              idPrefix={idPrefix}
              uomName={uoms.name}
              onAdd={() => addRow('uoms')}
              onRemove={(key) => removeRow('uoms', key)}
              onFactor={(key, factor) =>
                patchRow('uoms', key, (held) => ({
                  ...held,
                  conversionFactor: factor,
                }))
              }
              onPick={(key, uom) =>
                patchRow('uoms', key, (held) => ({ ...held, uom }))
              }
              onFetched={(key, uom, apply) =>
                patchRow('uoms', key, (held) =>
                  held.uom === uom ? apply(held) : held,
                )
              }
              parent={values}
            />
          ) : null}
          <div className='grid min-w-0 gap-3 @min-[28rem]/overlay:grid-cols-2'>
            {byName.has('standardPrice') && mode === 'create' ? (
              <StandardPrice
                field={byName.get('standardPrice')!}
                id={fieldId(idPrefix, 'standardPrice')}
                value={values.standardPrice ?? ''}
                unit={stockUnit}
                error={error('standardPrice')}
                onChange={(next) => set('standardPrice', next)}
              />
            ) : null}
            {/* The box already says the number comes with the save; the sentence under it is for the screen reader only. */}
            <div className='min-w-0 [&_[data-field=code]]:col-span-full [&_[id$=-hint]]:hidden'>
              <CodeField common={common} config={config} idPrefix={idPrefix} />
            </div>
          </div>
          {byName.has('hasVariants') || variantsShown ? (
            <div
              data-field='hasVariants'
              className='grid min-w-0 gap-3 rounded-xl border p-3'
            >
              {byName.has('hasVariants') ? (
                <label className='flex min-h-9 cursor-pointer items-center justify-between gap-3'>
                  <span className='grid min-w-0'>
                    <span className='font-medium'>
                      {title(byName.get('hasVariants'))}
                    </span>
                    <span className='text-13 text-muted-foreground'>
                      {t('shortForms.item.variantsHint')}
                    </span>
                  </span>
                  <Switch
                    aria-label={title(byName.get('hasVariants'))}
                    checked={values.hasVariants === 'true'}
                    disabled={Boolean(values.variantOf)}
                    onCheckedChange={(next) => {
                      set('hasVariants', next ? 'true' : 'false');
                      if (next && !rowsOf('variantAttributes').length)
                        addRow('variantAttributes');
                    }}
                  />
                </label>
              ) : null}
              {variantsShown && lineOf('variantAttributes') ? (
                <Attributes
                  rows={attributeRows}
                  refs={refs}
                  problems={problems}
                  idPrefix={idPrefix}
                  fields={lineOf('variantAttributes')!.fields}
                  onAdd={() => addRow('variantAttributes')}
                  onRemove={(key) => removeRow('variantAttributes', key)}
                  onPatch={(key, patch) =>
                    patchRow('variantAttributes', key, (held) => ({
                      ...held,
                      ...patch,
                    }))
                  }
                />
              ) : null}
            </div>
          ) : null}
          {rest.length ? <CatalogFields {...common} only={rest} /> : null}
          {restLines.length ? (
            <CatalogFields {...common} linesOnly={restLines} />
          ) : null}
        </div>
        <div
          className={cn(
            'grid min-w-0 content-start gap-4 bg-muted/40',
            kindInHead
              ? 'border-t px-4 py-4 sm:px-6 @min-[56rem]/item:border-t-0 @min-[56rem]/item:border-l'
              : 'rounded-xl p-3',
          )}
        >
          {stockShown &&
          (byName.has('defaultWarehouse') ||
            byName.has('hasBatchNo') ||
            lineOf('itemReorders')) ? (
            <Card icon={Warehouse} title={t('shortForms.item.stock')}>
              <div className='@container/overlay'>
                <CatalogFields {...common} only={['defaultWarehouse']} />
              </div>
              {lineOf('itemReorders') ? (
                <Reorders
                  rows={reorders}
                  unit={stockUnit}
                  refs={refs}
                  problems={problems}
                  idPrefix={idPrefix}
                  fields={lineOf('itemReorders')!.fields}
                  onAdd={() => addRow('itemReorders', { purpose: 'purchase' })}
                  onRemove={(key) => removeRow('itemReorders', key)}
                  onPatch={(key, patch) =>
                    patchRow('itemReorders', key, (held) => ({
                      ...withMax(held),
                      ...patch,
                    }))
                  }
                />
              ) : null}
              {goods ? (
                <LotFields
                  values={values}
                  shown={(name) => byName.has(name)}
                  idPrefix={idPrefix}
                  problems={problems}
                  set={set}
                />
              ) : null}
            </Card>
          ) : null}
          {barcodes === 'none' ? null : barcodeBox}
        </div>
      </div>
    </div>
  );
}

export function ItemKindPicker({
  field,
  value,
  onChange,
}: {
  readonly field: DescribedField;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <DocKindPicker
      label={t(field.title)}
      value={value}
      options={(field.options ?? []).map((option) => ({
        value: option.value,
        label: t(option.title),
      }))}
      onChange={onChange}
    />
  );
}

export function Card({
  icon: Icon,
  title,
  children,
}: {
  readonly icon: typeof Warehouse;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='@container/card grid min-w-0 gap-3 rounded-xl border bg-card p-4'>
      <h3 className='flex items-center gap-2 text-sm font-semibold'>
        <Icon aria-hidden className='size-4 text-primary' />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A picker of one catalog for a cell of the form, with the field's own options endpoint. */
export function Pick({
  owner = 'item',
  target,
  path,
  id,
  label,
  value,
  name,
  onChange,
  invalid,
  clearable = false,
  placeholder,
  className,
  clamp,
}: {
  /** The type the field belongs to, whose options endpoint is asked. */
  readonly owner?: string;
  readonly target: CatalogKey;
  /** `<field>` or `<line>.<field>`. */
  readonly path: string;
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly name?: string;
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly clearable?: boolean;
  readonly placeholder?: string;
  readonly className?: string;
  /** Lines the chosen name may take before it is cut (`CatalogPicker`). */
  readonly clamp?: 1 | 2 | 3;
}): ReactElement {
  const noun = useCatalogNoun();
  const { t } = useTranslation();
  return (
    <LinkPicker
      target={target}
      id={id}
      label={label}
      noun={noun(target)}
      source={`documents/${owner}/options/${path}`}
      value={value || null}
      selected={name && value ? { code: '', name, active: true } : undefined}
      onChange={(next) => onChange(next ?? '')}
      icon={CATALOG_ICONS[target]}
      tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
      clearable={clearable}
      invalid={invalid}
      placeholder={placeholder ?? t('catalogs.common.choosePlaceholder')}
      emptyText={placeholder}
      className={className}
      clamp={clamp}
    />
  );
}

/**
 * A link field as a row of buttons: the choices used most by the newest items, then the common ones, then the first of the
 * list, and "Khác" with the full picker (search and create). The buttons that do not fit one row are not drawn; a choice
 * that is not on a button shows in the picker, marked.
 */
export function ChipField({
  owner = 'item',
  clearable = false,
  field,
  target,
  id,
  value,
  refName,
  limit,
  preferred = [],
  error,
  onChange,
}: {
  /** The type the field belongs to: its options and its newest records give the buttons. */
  readonly owner?: string;
  /** A second press on the chosen button takes the choice back (a field that may stay empty). */
  readonly clearable?: boolean;
  readonly field: DescribedField;
  readonly target: CatalogKey;
  readonly id: string;
  readonly value: string;
  readonly refName?: string;
  readonly limit: number;
  readonly preferred?: readonly string[];
  readonly error: ReactNode;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [options, setOptions] = useState<readonly Option[]>([]);
  const wanted = preferred.join(',');
  useEffect(() => {
    let live = true;
    const read = async (query: Record<string, string> = {}) =>
      (
        await api.request<{ data: Option[] }>({
          path: `documents/${owner}/options/${field.name}`,
          query,
        })
      ).data;
    void (async () => {
      const recent = await api
        .request<{ data: { items: Record<string, unknown>[] } }>({
          path: `documents/${owner}/records`,
          query: { limit: 100 },
        })
        .then((answer) => answer.data.items)
        .catch(() => []);
      const count = new Map<string, number>();
      for (const item of recent) {
        const used = item[field.name];
        if (typeof used === 'string' && used)
          count.set(used, (count.get(used) ?? 0) + 1);
      }
      const most = [...count.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([key]) => key);
      const [first, used, common] = await Promise.all([
        read(),
        most.length ? read({ ids: most.join(',') }) : Promise.resolve([]),
        Promise.all(
          (wanted ? wanted.split(',') : []).map(async (word) =>
            (await read({ search: word })).find(
              (option) => option.name.toLocaleLowerCase('vi') === word,
            ),
          ),
        ),
      ]);
      const seen = new Map<string, Option>();
      for (const option of [
        ...most.flatMap((key) => used.find((one) => one.id === key) ?? []),
        ...common.flatMap((one) => one ?? []),
        ...first,
      ])
        if (!seen.has(option.id)) seen.set(option.id, option);
      if (live) setOptions([...seen.values()].slice(0, limit));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, owner, field.name, limit, wanted]);

  // How many buttons stand on the first row.
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(limit);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = (): void => {
      const chips = [...row.children] as HTMLElement[];
      const top = chips[0]?.offsetTop;
      const count = chips.filter((chip) => chip.offsetTop === top).length;
      setFit(count || limit);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [options, limit]);

  const onButton = options.slice(0, fit).some((option) => option.id === value);
  const other = value && !onButton;
  const label = t(field.title);
  return (
    <FormField
      id={id}
      fieldName={field.name}
      label={label}
      required={field.required}
      markOptional={false}
      error={error}
    >
      <div
        role='radiogroup'
        aria-label={label}
        aria-invalid={error ? true : undefined}
        className='flex min-w-0 items-start gap-2'
      >
        <div
          ref={rowRef}
          className='flex h-9 min-w-0 flex-1 flex-wrap items-start gap-2 overflow-hidden pointer-coarse:h-11'
        >
          {options.map((option, at) => {
            const on = option.id === value;
            return (
              <button
                key={option.id}
                type='button'
                role='radio'
                aria-checked={on}
                tabIndex={at < fit ? undefined : -1}
                onClick={() => onChange(on && clearable ? '' : option.id)}
                className={cn(
                  'h-9 max-w-full shrink-0 grow truncate rounded-(--radius-control) border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11',
                  on
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card hover:bg-muted',
                  at >= fit && 'invisible',
                )}
              >
                {option.name}
              </button>
            );
          })}
        </div>
        <div
          data-slot='chip-other'
          className={cn(
            'shrink-0 [&_[data-slot=catalog-picker]]:h-9 pointer-coarse:[&_[data-slot=catalog-picker]]:h-11',
            other
              ? // Filled like a chosen button, so a choice from the list reads as chosen.
                'w-40 [&_[data-slot=catalog-picker]]:border-primary [&_[data-slot=catalog-picker]]:bg-primary [&_[data-slot=catalog-picker]]:font-medium [&_[data-slot=catalog-picker]]:text-primary-foreground [&_[data-slot=catalog-picker]_*]:text-primary-foreground'
              : 'w-28',
          )}
        >
          <Pick
            owner={owner}
            target={target}
            path={field.name}
            id={id}
            label={label}
            value={other ? value : ''}
            name={refName}
            onChange={onChange}
            placeholder={t('shortForms.item.other')}
            className='w-full'
          />
        </div>
      </div>
    </FormField>
  );
}

const RemoveButton = ({
  label,
  onClick,
  className,
  icon: Icon = X,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly className?: string;
  readonly icon?: typeof X;
}): ReactElement => (
  <Button
    type='button'
    variant='ghost'
    size='icon-sm'
    aria-label={label}
    title={label}
    className={cn(
      'shrink-0 text-muted-foreground pointer-coarse:size-11',
      className,
    )}
    onClick={onClick}
  >
    <Icon aria-hidden />
  </Button>
);

const AddButton = ({
  children,
  onClick,
}: {
  readonly children: ReactNode;
  readonly onClick: () => void;
}): ReactElement => (
  <Button
    type='button'
    variant='ghost'
    size='sm'
    className='justify-self-start text-primary pointer-coarse:h-11'
    onClick={onClick}
  >
    <Plus data-icon='inline-start' />
    {children}
  </Button>
);

/** The errors of one line, under it. */
function LineErrors({
  table,
  index,
  problems,
}: {
  readonly table: string;
  readonly index: number;
  readonly problems: Readonly<Record<string, ReactNode>>;
}): ReactNode {
  const prefix = `lines.${table}.${index}.`;
  return Object.entries(problems)
    .filter(([path]) => path.startsWith(prefix))
    .map(([path, message]) => <FieldError key={path}>{message}</FieldError>);
}

const invalidAt = (
  problems: Readonly<Record<string, ReactNode>>,
  table: string,
  index: number,
  name: string,
): boolean => Boolean(problems[`lines.${table}.${index}.${name}`]);

/** A number with the unit it is counted in at its end. */
export function Amount({
  id,
  label,
  value,
  unit,
  money = false,
  invalid,
  onChange,
  className,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly money?: boolean;
  readonly invalid?: boolean;
  readonly onChange: (value: string) => void;
  readonly className?: string;
}): ReactElement {
  return (
    <span className={cn('relative block min-w-0', className)}>
      <NumberCell
        id={id}
        label={label}
        value={value}
        unit={money ? 'money' : 'number'}
        invalid={invalid}
        onChange={onChange}
        className={cn(
          'w-full pointer-coarse:h-11',
          unit.length > 4 ? 'pr-20' : unit ? 'pr-12' : null,
        )}
      />
      {unit ? (
        <span className='pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-13 text-muted-foreground'>
          {unit}
        </span>
      ) : null}
    </span>
  );
}

function StandardPrice({
  field,
  id,
  value,
  unit,
  error,
  onChange,
}: {
  readonly field: DescribedField;
  readonly id: string;
  readonly value: string;
  readonly unit: string;
  readonly error: ReactNode;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const currency = useMoneyUnit();
  // The books' own money is said as people write it ("đ / kg"); any other currency keeps its code.
  const sign = currency === 'VND' ? 'đ' : currency;
  return (
    <FormField
      id={id}
      fieldName={field.name}
      label={t(field.title)}
      markOptional={false}
      error={error}
    >
      <Amount
        id={id}
        label={t(field.title)}
        value={value}
        unit={unit ? `${sign} / ${unit}` : sign}
        money
        invalid={Boolean(error)}
        onChange={onChange}
      />
    </FormField>
  );
}

/** "Mã": typed while numbering by hand is on, else it says the number comes with the save. A saved item shows it in its head. */
export function CodeField({
  common,
  config,
  idPrefix,
}: {
  readonly common: Omit<CatalogFieldsProps, 'only'>;
  readonly config: CatalogConfig;
  readonly idPrefix: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const field = formFields(common.description).find(
    (item) => item.name === 'code',
  );
  const asked =
    Boolean(field) && common.mode === 'create' && !hidesCode(config);
  const manual = useManualNumber(config.key, asked);
  if (!asked || !field || manual === undefined) return null;
  if (manual) return <CatalogFields {...common} only={['code']} />;
  const id = fieldId(idPrefix, 'code');
  return (
    <FormField id={id} label={t(field.title)} markOptional={false}>
      <Input
        id={id}
        disabled
        placeholder={t('catalogForm.create.codeAuto')}
        className='pointer-coarse:h-11'
      />
    </FormField>
  );
}

export function Conversions({
  rows,
  stockUom,
  stockUnit,
  refs,
  problems,
  idPrefix,
  uomName,
  parent,
  onAdd,
  onRemove,
  onPick,
  onFactor,
  onFetched,
}: {
  readonly rows: readonly LineDraft[];
  readonly stockUom: string;
  readonly stockUnit: string;
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, ReactNode>>;
  readonly idPrefix: string;
  readonly uomName: (id: unknown) => string;
  readonly parent: Values;
  readonly onAdd: () => void;
  readonly onRemove: (key: string) => void;
  readonly onPick: (key: string, uom: string) => void;
  readonly onFactor: (key: string, factor: string) => void;
  readonly onFetched: (
    key: string,
    uom: string,
    apply: (held: Values) => Values,
  ) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  // The common conversion table offers its factor when the unit is chosen; the person may type another.
  const fetch = ITEM_UOMS_SPEC.fetchOnPick?.uom;
  const pick = (key: string, uom: string): void => {
    onPick(key, uom);
    if (!uom || !stockUom || !fetch?.path) return;
    void api
      .request<{ data: Record<string, unknown> }>({ path: fetch.path(uom) })
      .then(({ data }) =>
        onFetched(
          key,
          uom,
          (held) => fetch.apply?.(data, held, parent) ?? held,
        ),
      )
      .catch(() => undefined);
  };
  return (
    <div data-field='uoms' className='grid min-w-0 gap-2'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='text-13 font-medium'>
          {t('shortForms.item.conversions')}
        </span>
        <AddButton onClick={onAdd}>
          {t('shortForms.item.addConversion')}
        </AddButton>
      </div>
      {rows.map((row, index) => (
        <div key={row.key} className='grid min-w-0 gap-1'>
          <div className='flex min-w-0 items-center gap-2'>
            <span className='shrink-0 text-muted-foreground'>1</span>
            <div className='min-w-0 flex-1 basis-32'>
              <Pick
                target='uom'
                path='uoms.uom'
                id={fieldId(idPrefix, `uoms-${index}-uom`)}
                label={t('catalogs.fields.uom')}
                value={row.values.uom ?? ''}
                name={
                  uomName(row.values.uom) ||
                  refs?.uom?.[row.values.uom ?? '']?.name
                }
                invalid={invalidAt(problems, 'uoms', index, 'uom')}
                onChange={(next) => pick(row.key, next)}
              />
            </div>
            <span className='shrink-0 text-muted-foreground'>=</span>
            <Amount
              id={fieldId(idPrefix, `uoms-${index}-conversionFactor`)}
              label={t('catalogs.itemUoms.factor', { unit: stockUnit })}
              value={row.values.conversionFactor ?? ''}
              unit={stockUnit}
              invalid={invalidAt(problems, 'uoms', index, 'conversionFactor')}
              onChange={(next) => onFactor(row.key, next)}
              className='flex-1 basis-32'
            />
            <RemoveButton
              label={t('shortForms.item.remove', { row: index + 1 })}
              onClick={() => onRemove(row.key)}
            />
          </div>
          <LineErrors table='uoms' index={index} problems={problems} />
        </div>
      ))}
    </div>
  );
}

export function Attributes({
  rows,
  refs,
  problems,
  idPrefix,
  fields,
  onAdd,
  onRemove,
  onPatch,
}: {
  readonly rows: readonly LineDraft[];
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, ReactNode>>;
  readonly idPrefix: string;
  readonly fields: readonly DescribedField[];
  readonly onAdd: () => void;
  readonly onRemove: (key: string) => void;
  readonly onPatch: (key: string, patch: Values) => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleOf = (name: string): string => {
    const field = fields.find((item) => item.name === name);
    return field ? t(field.title) : name;
  };
  return (
    <div data-field='variantAttributes' className='grid min-w-0 gap-2'>
      {rows.length ? (
        <div className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] gap-2 text-13 font-medium'>
          <span>
            {titleOf('attribute')}
            <span aria-hidden className='text-destructive'>
              *
            </span>
          </span>
          <span className='@max-[34rem]/card:hidden'>
            {titleOf('attributeValue')}
          </span>
        </div>
      ) : null}
      {rows.map((row, index) => (
        <div key={row.key} className='grid min-w-0 gap-1'>
          <div className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2 @max-[34rem]/card:grid-cols-[minmax(0,1fr)_2rem] @max-[34rem]/card:[&>input]:col-start-1 @max-[34rem]/card:[&>input]:row-start-2'>
            <Pick
              target='itemAttribute'
              path='variantAttributes.attribute'
              id={fieldId(idPrefix, `variantAttributes-${index}-attribute`)}
              label={titleOf('attribute')}
              value={row.values.attribute ?? ''}
              name={refs?.itemAttribute?.[row.values.attribute ?? '']?.name}
              invalid={invalidAt(
                problems,
                'variantAttributes',
                index,
                'attribute',
              )}
              onChange={(next) => onPatch(row.key, { attribute: next })}
            />
            <Input
              id={fieldId(
                idPrefix,
                `variantAttributes-${index}-attributeValue`,
              )}
              aria-label={titleOf('attributeValue')}
              aria-invalid={
                invalidAt(
                  problems,
                  'variantAttributes',
                  index,
                  'attributeValue',
                ) || undefined
              }
              placeholder={t('shortForms.item.valueMayBeEmpty')}
              autoComplete='off'
              className='pointer-coarse:h-11'
              value={row.values.attributeValue ?? ''}
              onChange={(event) =>
                onPatch(row.key, { attributeValue: event.target.value })
              }
            />
            <RemoveButton
              label={t('shortForms.item.remove', { row: index + 1 })}
              onClick={() => onRemove(row.key)}
            />
          </div>
          <LineErrors
            table='variantAttributes'
            index={index}
            problems={problems}
          />
        </div>
      ))}
      <AddButton onClick={onAdd}>{t('shortForms.item.addAttribute')}</AddButton>
    </div>
  );
}

export function Reorders({
  rows,
  unit,
  refs,
  problems,
  idPrefix,
  fields,
  onAdd,
  onRemove,
  onPatch,
  now,
}: {
  readonly rows: readonly LineDraft[];
  readonly unit: string;
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, ReactNode>>;
  readonly idPrefix: string;
  readonly fields: readonly DescribedField[];
  readonly onAdd: () => void;
  readonly onRemove: (key: string) => void;
  readonly onPatch: (key: string, patch: Values) => void;
  /** The record's "Hiện nay" of a row: what its warehouse holds and misses. */
  readonly now?: (row: LineDraft) => ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const fieldOf = (name: string) => fields.find((item) => item.name === name);
  const titleOf = (name: string): string => {
    const field = fieldOf(name);
    return field ? t(field.title) : name;
  };
  return (
    <div data-field='itemReorders' className='grid min-w-0 gap-2'>
      <span className='text-13 font-medium'>
        {t('shortForms.item.reorder')}
      </span>
      {rows.map((row, index) => {
        const id = (name: string) =>
          fieldId(idPrefix, `itemReorders-${index}-${name}`);
        const invalid = (name: string) =>
          invalidAt(problems, 'itemReorders', index, name);
        const warehouse = (
          name: 'warehouse' | 'fromWarehouse' | 'warehouseGroup',
        ) => (
          <Pick
            target='warehouse'
            path={`itemReorders.${name}`}
            id={id(name)}
            label={titleOf(name)}
            value={row.values[name] ?? ''}
            name={refs?.warehouse?.[row.values[name] ?? '']?.name}
            invalid={invalid(name)}
            clearable={name === 'warehouseGroup'}
            placeholder={
              name === 'warehouseGroup'
                ? t('shortForms.item.noGroup')
                : undefined
            }
            className='w-full'
            onChange={(next) => onPatch(row.key, { [name]: next })}
          />
        );
        /** A label over its box, what is wrong with it under it. */
        const cell = (
          name: string,
          label: string,
          control: ReactNode,
          className?: string,
        ): ReactElement => {
          const wrong = problems[`lines.itemReorders.${index}.${name}`];
          return (
            <div
              data-field={name}
              className={cn('grid min-w-0 content-start gap-1', className)}
            >
              <label
                htmlFor={id(name)}
                // One line at 1024 too, so the two boxes of a row stay level.
                className='text-13 font-medium whitespace-nowrap text-muted-foreground'
              >
                {label}
              </label>
              {control}
              {wrong ? <FieldError>{wrong}</FieldError> : null}
            </div>
          );
        };
        const moving = row.values.purpose === 'transfer';
        const level = row.values.reorderLevel ?? '';
        const max = maxShown(row.values);
        const example = reorderExample(level, max);
        const wrongMax =
          problems[`lines.itemReorders.${index}.maxLevel`] ??
          (problems[`lines.itemReorders.${index}.reorderQty`]
            ? t('shortForms.item.maxRequired')
            : undefined);
        const amount = (
          name: 'reorderLevel' | 'maxLevel',
          label: string,
          value: string,
        ) => (
          <Amount
            id={id(name)}
            label={label}
            value={value}
            unit={unit}
            invalid={
              name === 'maxLevel' ? Boolean(wrongMax) : invalid('reorderLevel')
            }
            onChange={(next) => onPatch(row.key, { [name]: next })}
          />
        );
        return (
          <div
            key={row.key}
            data-slot='reorder-block'
            className='grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] gap-x-2 gap-y-3 rounded-lg border bg-muted/30 p-3 @min-[24rem]/card:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] @min-[24rem]/card:gap-x-3'
          >
            {cell(
              'warehouse',
              t('shortForms.item.watch'),
              warehouse('warehouse'),
              'col-start-1',
            )}
            <RemoveButton
              label={t('shortForms.item.remove', { row: index + 1 })}
              onClick={() => onRemove(row.key)}
              className='col-start-2 row-start-1 mt-5 self-start @min-[24rem]/card:col-start-3'
            />
            <div className='col-start-1 grid min-w-0 grid-cols-2 content-start gap-2 @min-[24rem]/card:col-start-2 @min-[24rem]/card:row-start-1'>
              {cell(
                'reorderLevel',
                t('shortForms.item.minimum'),
                amount('reorderLevel', t('shortForms.item.minimum'), level),
              )}
              <div
                data-field='maxLevel'
                className='grid min-w-0 content-start gap-1'
              >
                <label
                  htmlFor={id('maxLevel')}
                  className='text-13 font-medium whitespace-nowrap text-muted-foreground'
                >
                  {t('shortForms.item.maximum')}
                </label>
                {amount('maxLevel', t('shortForms.item.maximum'), max)}
                {wrongMax ? <FieldError>{wrongMax}</FieldError> : null}
              </div>
            </div>
            {cell(
              'purpose',
              t('shortForms.item.method'),
              <div className='min-w-0 [&_[data-slot=toggle-group]]:w-full [&_[data-slot=toggle-group]_button]:flex-auto [&_[data-slot=toggle-group]_button]:px-1.5'>
                <ChoiceField
                  id={id('purpose')}
                  label={titleOf('purpose')}
                  value={row.values.purpose ?? ''}
                  options={(fieldOf('purpose')?.options ?? []).map(
                    (option) => ({
                      value: option.value,
                      label: t(option.title),
                    }),
                  )}
                  invalid={invalid('purpose')}
                  clearable={false}
                  onChange={(next) =>
                    onPatch(row.key, {
                      purpose: next,
                      ...(next === 'transfer' ? {} : { fromWarehouse: '' }),
                    })
                  }
                />
              </div>,
              'col-start-1 @min-[24rem]/card:col-end-3',
            )}
            {moving && fieldOf('fromWarehouse')
              ? cell(
                  'fromWarehouse',
                  t('shortForms.item.takeFrom'),
                  warehouse('fromWarehouse'),
                  'col-start-1',
                )
              : null}
            {fieldOf('warehouseGroup')
              ? cell(
                  'warehouseGroup',
                  t('shortForms.item.sumGroup'),
                  warehouse('warehouseGroup'),
                  moving
                    ? 'col-start-1 @min-[24rem]/card:col-start-2'
                    : 'col-start-1',
                )
              : null}
            {example ? (
              <p
                data-slot='reorder-example'
                className='col-start-1 rounded-lg bg-primary/10 px-3 py-2 text-13 text-muted-foreground @min-[24rem]/card:col-end-3'
              >
                {t(
                  `shortForms.item.example.${
                    row.values.purpose === 'transfer'
                      ? 'transfer'
                      : row.values.purpose === 'issue'
                        ? 'issue'
                        : 'purchase'
                  }`,
                  {
                    left: `${formatAmount(example.left, i18n.language)} ${unit}`,
                    need: `${formatAmount(example.need, i18n.language)} ${unit}`,
                    max: formatAmount(max, i18n.language),
                  },
                )}
              </p>
            ) : null}
            {now ? (
              <div className='col-start-1 @min-[24rem]/card:col-span-2'>
                {now(row)}
              </div>
            ) : null}
          </div>
        );
      })}
      <AddButton onClick={onAdd}>{t('shortForms.item.addWarehouse')}</AddButton>
    </div>
  );
}

/** "With 40 left it asks for 210", worked out by the server's own formula; nothing while the numbers say nothing. */
function reorderExample(
  level: string,
  max: string,
): { left: string; need: string } | null {
  const low = Number(level);
  const high = Number(max);
  if (!(low > 0) || !(high > low)) return null;
  const left = Math.round(low * 0.8);
  const need = reorderNeed({ level: low, max: high, qty: 0 }, left);
  return need > 0 ? { left: String(left), need: String(need) } : null;
}

/** Quản lý theo lô, có hạn dùng, dùng được trong N ngày. */
export function LotFields({
  values,
  shown,
  locked,
  hint,
  lockReason,
  spread = false,
  idPrefix,
  problems,
  set,
}: {
  /** In place of the sentence under the switch: the record says the next batch number. */
  readonly hint?: string;
  /** Why the switch cannot change (stock has moved): said under it, with a padlock beside it. */
  readonly lockReason?: string;
  /** The record's card: "Có hạn dùng" and "Dùng được trong" on a row each. */
  readonly spread?: boolean;
  readonly values: Values;
  /** The fields the project has on the item: expiry leaves with its feature. */
  readonly shown: (name: string) => boolean;
  /** The item has stock entries, so whether it is kept by batch cannot change. */
  readonly locked?: boolean;
  readonly idPrefix: string;
  readonly problems: Readonly<Record<string, ReactNode>>;
  readonly set: (name: string, value: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!shown('hasBatchNo')) return null;
  const lots = values.hasBatchNo === 'true';
  const expiry = values.hasExpiryDate === 'true';
  const days = fieldId(idPrefix, 'shelfLifeInDays');
  return (
    <div data-slot='lot-fields' className='grid min-w-0 gap-3 border-t pt-3'>
      <label
        data-field='hasBatchNo'
        className='flex min-h-11 cursor-pointer items-center justify-between gap-3'
      >
        <span className='grid min-w-0'>
          <span className='font-semibold'>{t('shortForms.item.lots')}</span>
          {lockReason ? (
            <span className='text-13 text-muted-foreground'>{lockReason}</span>
          ) : null}
          {hint || !lockReason ? (
            <span className='text-13 text-muted-foreground'>
              {hint ?? t('shortForms.item.lotsHint')}
            </span>
          ) : null}
        </span>
        {lockReason ? (
          <Lock
            aria-hidden
            className='ml-auto size-4 shrink-0 text-muted-foreground'
          />
        ) : null}
        <Switch
          id={fieldId(idPrefix, 'hasBatchNo')}
          aria-label={t('shortForms.item.lots')}
          checked={lots}
          disabled={locked}
          onCheckedChange={(next) => {
            set('hasBatchNo', next ? 'true' : 'false');
            if (!next && expiry) set('hasExpiryDate', 'false');
            if (!next && values.shelfLifeInDays) set('shelfLifeInDays', '');
          }}
        />
      </label>
      {problems.hasBatchNo ? (
        <FieldError>{problems.hasBatchNo}</FieldError>
      ) : null}
      {lots && shown('hasExpiryDate') ? (
        <div className='grid min-w-0 gap-1 rounded-lg bg-muted/50 px-3 py-2'>
          <div
            className={cn(
              'flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2',
              spread && 'flex-col items-stretch',
            )}
          >
            <label
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-3 font-semibold',
                spread && 'justify-between',
              )}
            >
              {t('shortForms.item.expiry')}
              <Switch
                aria-label={t('shortForms.item.expiry')}
                checked={expiry}
                onCheckedChange={(next) => {
                  set('hasExpiryDate', next ? 'true' : 'false');
                  if (!next && values.shelfLifeInDays)
                    set('shelfLifeInDays', '');
                }}
              />
            </label>
            {expiry ? (
              <span
                data-field='shelfLifeInDays'
                className={cn(
                  'ml-auto flex items-center gap-2',
                  spread && 'ml-0 justify-between',
                )}
              >
                <label
                  htmlFor={days}
                  className={
                    spread ? undefined : 'text-13 text-muted-foreground'
                  }
                >
                  {t('shortForms.item.shelfLife')}
                </label>
                <span className='relative block w-28'>
                  <Input
                    id={days}
                    inputMode='numeric'
                    className='w-full pr-12 text-right tabular-nums pointer-coarse:h-11'
                    value={values.shelfLifeInDays ?? ''}
                    aria-invalid={
                      Boolean(problems.shelfLifeInDays) || undefined
                    }
                    onChange={(event) =>
                      set(
                        'shelfLifeInDays',
                        event.target.value.replace(/\D/gu, ''),
                      )
                    }
                  />
                  <span className='pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-13 text-muted-foreground'>
                    {t('shortForms.item.days')}
                  </span>
                </span>
              </span>
            ) : null}
          </div>
          {problems.shelfLifeInDays ? (
            <FieldError>{problems.shelfLifeInDays}</FieldError>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A short list to pick from, always a box of the column's width. */
function SelectBox({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
}: {
  readonly id: string;
  readonly label: string;
  /** What the box asks for while nothing is chosen: the column headings are not there on a narrow card. */
  readonly placeholder?: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <Select
      value={value || null}
      items={options}
      onValueChange={(next) => onChange(String(next ?? ''))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className='w-full min-w-0 pointer-coarse:h-11!'
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The item another record already printed this code for, or ''. Without the right to ask, the save still refuses it. */
function useCodeOwners(
  codes: readonly string[],
  recordId: string | undefined,
): ReadonlyMap<string, string> {
  const api = useApiClient();
  const [owners, setOwners] = useState<ReadonlyMap<string, string>>(new Map());
  // A code the record already holds was checked when it was saved: only what is typed is asked about.
  const askedRef = useRef(new Set<string>(codes.filter(Boolean)));
  const wanted = JSON.stringify(codes.filter(Boolean));
  useEffect(() => {
    // Asked once the typing (or the scanner) has paused.
    const timer = setTimeout(() => {
      for (const code of JSON.parse(wanted) as string[]) {
        if (askedRef.current.has(code)) continue;
        askedRef.current.add(code);
        void api
          .request<{
            data: {
              matches: {
                source: string;
                itemCode: string | null;
                itemName: string | null;
              }[];
            };
          }>({ path: 'stock/scan', query: { code } })
          .then(({ data }) => {
            const other = data.matches.find(
              (match) =>
                match.source === 'barcode' && match.itemCode !== recordId,
            );
            if (other)
              setOwners((held) =>
                new Map(held).set(code, other.itemName ?? ''),
              );
          })
          .catch(() => undefined);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [api, wanted, recordId]);
  return owners;
}

function Barcodes({
  rows,
  latest,
  conversions,
  stockUom,
  uomName,
  fields,
  problems,
  idPrefix,
  recordId,
  onRows,
  wide,
}: {
  /** The record's tab: a scan box over the lines and, with room, what one scan fills. */
  readonly wide?: boolean;
  readonly rows: readonly LineDraft[];
  readonly latest: () => readonly LineDraft[];
  readonly conversions: readonly LineDraft[];
  readonly stockUom: string;
  readonly uomName: (id: unknown) => string;
  readonly fields: readonly DescribedField[];
  readonly problems: Readonly<Record<string, ReactNode>>;
  readonly idPrefix: string;
  readonly recordId?: string;
  readonly onRows: (rows: readonly LineDraft[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const titleOf = (name: string): string => {
    const field = fields.find((item) => item.name === name);
    return field ? t(field.title) : name;
  };
  const types =
    fields.find((item) => item.name === 'barcodeType')?.options ?? [];
  // An item with no code yet still shows one box to scan into; it becomes a line with the first key.
  const [blankKey, setBlankKey] = useState(() => newLineKey(0));
  const shown = rows.length ? rows : [{ key: blankKey, values: {} as Values }];
  const owners = useCodeOwners(
    rows.map((row) => (row.values.barcode ?? '').trim()),
    recordId,
  );
  const patch = (key: string, change: (held: Values) => Values): void => {
    const held = latest();
    const base = held.length ? held : [{ key: blankKey, values: {} as Values }];
    onRows(
      base.map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  };
  const rootRef = useRef<HTMLDivElement | null>(null);
  const focusRef = useRef<string>(undefined);
  useEffect(() => {
    const key = focusRef.current;
    if (!key) return;
    const input = rootRef.current?.querySelector<HTMLInputElement>(
      `[data-barcode-row="${key}"] input`,
    );
    if (!input) return;
    focusRef.current = undefined;
    input.focus();
  });
  const add = (): string => {
    const held = latest();
    const base = held.length ? held : [{ key: blankKey, values: {} as Values }];
    const key = newLineKey(base.length);
    onRows([...base, { key, values: {} }]);
    focusRef.current = key;
    return key;
  };
  /** Enter after a scan: the next empty box, so codes are scanned one after another. */
  const next = (index: number): void => {
    if (!(shown[index]?.values.barcode ?? '').trim()) return;
    const empty = shown.find(
      (row, at) => at > index && !(row.values.barcode ?? '').trim(),
    );
    if (empty)
      rootRef.current
        ?.querySelector<HTMLInputElement>(
          `[data-barcode-row="${empty.key}"] input`,
        )
        ?.focus();
    else add();
  };
  const units = [
    stockUom,
    ...conversions.map((row) => row.values.uom ?? ''),
  ].filter((id, at, all) => id && all.indexOf(id) === at);
  // Three columns from 24rem (the card at 1024), with narrower boxes until there is room for the wide ones.
  const columns = cn(
    '@min-[24rem]/card:grid-cols-[minmax(0,1fr)_6.5rem_5rem_2rem] @min-[26rem]/card:grid-cols-[minmax(0,1fr)_8rem_6rem_2rem]',
    wide &&
      '@min-[44rem]/card:grid-cols-[3rem_minmax(0,1fr)_10rem_8rem_13rem_3rem]',
  );
  // With room, the record's tab draws a ruled table (mock mau-xem-mat-hang-ma-vach); narrower, plain rows.
  const ruled = wide
    ? '@min-[44rem]/card:gap-0 @min-[44rem]/card:[&>*]:self-stretch @min-[44rem]/card:[&>*]:border-l @min-[44rem]/card:[&>*]:px-3 @min-[44rem]/card:[&>*:first-child]:border-l-0'
    : undefined;
  const [scan, setScan] = useState('');
  /** A code from the box on top takes the first empty line, or a new one. */
  const take = (code: string): void => {
    const value = code.trim();
    if (!value) return;
    const held = latest();
    const empty = held.find((row) => !(row.values.barcode ?? '').trim());
    onRows(
      empty
        ? held.map((row) =>
            row === empty
              ? { ...row, values: withCode(row.values, value) }
              : row,
          )
        : [
            ...held,
            { key: newLineKey(held.length), values: withCode({}, value) },
          ],
    );
    setScan('');
  };
  const filled = (uom: string): ReactNode => {
    const factor = conversions.find((row) => row.values.uom === uom)?.values
      .conversionFactor;
    return (
      <span className='text-13'>
        <b>1 {uomName(uom)}</b>
        {uom !== stockUom && factor ? (
          <span className='ml-2 text-muted-foreground'>
            {t('itemView.barcode.equals', {
              qty: factor,
              unit: uomName(stockUom),
            })}
          </span>
        ) : null}
      </span>
    );
  };
  return (
    <div ref={rootRef} data-field='barcodes' className='grid min-w-0 gap-2'>
      {wide ? (
        <span className='relative block'>
          <ScanBarcode
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-primary'
          />
          <Input
            data-slot='barcode-scan'
            aria-label={t('itemView.barcode.scan')}
            placeholder={t('itemView.barcode.scan')}
            autoComplete='off'
            className='h-12 border-primary/30 bg-primary/5 pr-20 pl-10'
            value={scan}
            onChange={(event) => setScan(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.ctrlKey || event.metaKey)
                return;
              event.preventDefault();
              take(scan);
            }}
          />
          <kbd className='pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-muted px-2 py-0.5 text-12 font-semibold text-muted-foreground pointer-coarse:hidden'>
            Enter
          </kbd>
        </span>
      ) : null}
      <div
        className={
          wide
            ? '@min-[44rem]/card:overflow-hidden @min-[44rem]/card:rounded-xl @min-[44rem]/card:border @min-[44rem]/card:bg-card'
            : 'contents'
        }
      >
        <div
          className={cn(
            'hidden gap-2 text-13 font-medium @min-[24rem]/card:grid',
            columns,
            ruled,
            wide &&
              '@min-[44rem]/card:bg-muted/40 @min-[44rem]/card:text-muted-foreground @min-[44rem]/card:[&>*]:py-2.5',
          )}
        >
          {wide ? (
            <span className='hidden @min-[44rem]/card:block'>#</span>
          ) : null}
          <span>{titleOf('barcode')}</span>
          <span>{titleOf('barcodeType')}</span>
          <span>{titleOf('uom')}</span>
          {wide ? (
            <span className='hidden @min-[44rem]/card:block'>
              {t('itemView.barcode.fills')}
            </span>
          ) : null}
        </div>
        {shown.map((row, index) => {
          const code = (row.values.barcode ?? '').trim();
          const owner = owners.get(code);
          const problem = codeProblem(row.values);
          const local = repeatsCode(shown, index)
            ? t('shortForms.item.codeTwice')
            : owner !== undefined && code
              ? t('shortForms.item.codeTaken', { item: owner })
              : problem
                ? problem.kind === 'checkDigit'
                  ? t('shortForms.item.checkDigit', { digit: problem.expected })
                  : t('shortForms.item.shape')
                : undefined;
          const id = (name: string) =>
            fieldId(idPrefix, `barcodes-${index}-${name}`);
          const fromServer = rows.length
            ? Object.keys(problems).some((path) =>
                path.startsWith(`lines.barcodes.${index}.`),
              )
            : false;
          return (
            <div
              key={row.key}
              data-barcode-row={row.key}
              className={cn(
                'grid min-w-0 gap-1',
                wide && '@min-[44rem]/card:gap-0 @min-[44rem]/card:border-t',
              )}
            >
              <div
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2',
                  columns,
                  ruled,
                  wide &&
                    '@min-[44rem]/card:[&>*]:content-center @min-[44rem]/card:[&>*]:py-3',
                )}
              >
                {wide ? (
                  <span className='hidden text-muted-foreground @min-[44rem]/card:grid'>
                    {index + 1}
                  </span>
                ) : null}
                <span className='col-span-3 flex min-w-0 items-center gap-1 @min-[24rem]/card:col-span-1'>
                  <span className='relative block min-w-0 flex-1'>
                    <Input
                      id={id('barcode')}
                      aria-label={titleOf('barcode')}
                      aria-invalid={Boolean(local) || fromServer || undefined}
                      autoComplete='off'
                      enterKeyHint='next'
                      maxLength={140}
                      className='pr-8 tabular-nums pointer-coarse:h-11 pointer-coarse:pr-3'
                      value={row.values.barcode ?? ''}
                      onChange={(event) =>
                        patch(row.key, (held) =>
                          withCode(held, event.target.value),
                        )
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key !== 'Enter' ||
                          event.ctrlKey ||
                          event.metaKey
                        )
                          return;
                        // A scanner ends with Enter: it never saves the form.
                        event.preventDefault();
                        next(index);
                      }}
                    />
                    <ScanBarcode
                      aria-hidden
                      className='pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground pointer-coarse:hidden'
                    />
                  </span>
                  <span className='shrink-0 [&_button]:w-11 [&_button]:px-0'>
                    <ScanCamera
                      iconOnly
                      onCode={(scanned) => {
                        patch(row.key, (held) => withCode(held, scanned));
                      }}
                    />
                  </span>
                </span>
                <span className='relative block min-w-0'>
                  <SelectBox
                    id={id('barcodeType')}
                    label={titleOf('barcodeType')}
                    placeholder={t('shortForms.item.barcodeTypeHint')}
                    value={row.values.barcodeType ?? ''}
                    options={types.map((option) => ({
                      value: option.value,
                      label: t(option.title),
                    }))}
                    onChange={(type) =>
                      patch(row.key, (held) => withType(held, type))
                    }
                  />
                  {/* Inside the box, and only where the chosen type is refused: the row's own × is the other way out. */}
                  {problem && row.values.barcodeType ? (
                    <button
                      type='button'
                      aria-label={t('catalogs.tree.chooseClear', {
                        field: titleOf('barcodeType'),
                      })}
                      className='absolute top-1/2 right-7 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground hover:text-foreground'
                      onClick={() =>
                        patch(row.key, (held) => withType(held, ''))
                      }
                    >
                      <X className='size-3.5' />
                    </button>
                  ) : null}
                </span>
                <span className='grid min-w-0'>
                  <SelectBox
                    id={id('uom')}
                    label={titleOf('uom')}
                    placeholder={t('shortForms.item.barcodeUomHint')}
                    value={row.values.uom || stockUom}
                    options={units.map((unit) => ({
                      value: unit,
                      label: uomName(unit),
                    }))}
                    // The stock unit is kept as "not chosen", so the row follows when the stock unit changes.
                    onChange={(unit) =>
                      patch(row.key, (held) => ({
                        ...held,
                        uom: unit === stockUom ? '' : unit,
                      }))
                    }
                  />
                </span>
                {wide ? (
                  <span className='hidden @min-[44rem]/card:block'>
                    {code && !local ? filled(row.values.uom || stockUom) : null}
                  </span>
                ) : null}
                {rows.length ? (
                  <span className='grid place-content-center'>
                    <RemoveButton
                      icon={wide ? Trash2 : X}
                      label={t('shortForms.item.remove', { row: index + 1 })}
                      onClick={() => {
                        // The cursor stays among the codes: the row beside the one that left, or the new blank one.
                        let beside = (rows[index - 1] ?? rows[index + 1])?.key;
                        if (rows.length === 1) {
                          beside = newLineKey(1);
                          setBlankKey(beside);
                        }
                        onRows(latest().filter((held) => held.key !== row.key));
                        focusRef.current = beside;
                      }}
                    />
                  </span>
                ) : (
                  <span />
                )}
              </div>
              <div
                className={cn(
                  'empty:hidden',
                  wide && '@min-[44rem]/card:px-3 @min-[44rem]/card:pb-2',
                )}
              >
                {local ? <FieldError>{local}</FieldError> : null}
                {rows.length && !local ? (
                  <LineErrors
                    table='barcodes'
                    index={index}
                    problems={problems}
                  />
                ) : null}
              </div>
            </div>
          );
        })}
        <div
          className={
            wide
              ? '@min-[44rem]/card:border-t @min-[44rem]/card:px-2'
              : undefined
          }
        >
          <AddButton onClick={() => add()}>
            {t('shortForms.item.addBarcode')}
          </AddButton>
        </div>
      </div>
    </div>
  );
}
