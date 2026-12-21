import { InvoiceAssetCell } from '../assets/invoice-asset-cell.js';
import { useTranslation } from '@nocobase/i18n/client';
import type { KeyboardEvent, ReactNode } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocField,
  DocSwitchField,
  DOC_INVALID_CLASS,
  type DocDetail,
} from '#components/document-form';
import { CatalogText } from './catalog-text.js';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';

import { holds, type Rule } from '../../catalogs/conditions.js';
import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
} from '../../catalogs/config.js';
import { useRateLocked } from '#hooks/use-rate-lock';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { ChoiceField, CountInput } from '../../catalogs/inputs.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { useCatalogNoun } from '../../catalogs/noun.js';
import { PercentInput } from '../../catalogs/inputs.js';
import { DimensionPicker } from '../dimensions/dimension-picker.js';
import {
  useDimensions,
  type DimensionDefinition,
} from '../dimensions/use-dimensions.js';
import type { InvoiceKind } from './kinds.js';
import {
  checkConfigOf,
  DISCOUNT_BLOCK,
  PURCHASE_HEAD,
  SALES_HEAD,
} from './kinds.js';
import { NumberCell } from './number-cell.js';
import { cellUnit, type CellUnit, type LineTable } from './row-rules.js';

/**
 * The cells of the invoice form: one place that turns a field of the type's description into the control that edits it, in the
 * frame's own cell (`DocField`: a star for a required field, never "không bắt buộc", an error under the cell). The head's cells
 * and a line's cells go through the same switch, so a catalog link, a choice, a date, a number in its unit, a note are drawn one
 * way. The rules (`kinds.ts`: `depends`, `mandatory`, `expected`, `readOnlyWhen`) are the ones the check before saving reads.
 */

const idOf = (prefix: string, name: string): string =>
  `${prefix}-${name.replace(/\./gu, '-')}`;

const dateFormats = new Map<string, Intl.DateTimeFormat>();
/** One formatter per language, made once (a panel reads a dozen dates and figures every time it is worked out). */
const dateFormat = (language: string): Intl.DateTimeFormat => {
  let format = dateFormats.get(language);
  if (!format) {
    format = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    dateFormats.set(language, format);
  }
  return format;
};

/** A read-only value as text, in its unit. */
export function readText(
  field: DescribedField | undefined,
  value: string,
  unit: CellUnit | undefined,
  language: string,
  t: (key: string) => string,
  refs?: CatalogRefs,
): string {
  if (!value) return '';
  if (field?.type === 'catalog' && field.catalog) {
    const known = refs?.[field.catalog]?.[value];
    return known ? known.name : value;
  }
  if (field?.type === 'choice') {
    const option = field.options?.find((item) => item.value === value);
    return option ? t(option.title) : value;
  }
  if (field?.type === 'boolean')
    return value === 'true' ? t('dataTable.filter.yes') : '';
  if (field?.type === 'date' && /^\d{4}-\d{2}-\d{2}/u.test(value))
    return dateFormat(language).format(
      new Date(`${value.slice(0, 10)}T00:00:00Z`),
    );
  if (unit === 'percent') return `${formatAmount(value, language)}%`;
  if (unit) return formatAmount(value, language);
  return value;
}

export interface FieldKitOptions {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, nothing can be typed (the invoice reads). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** What the accounting settings say that a rule reads (`discountAccounting`). */
  readonly parent?: Readonly<Record<string, string>>;
  readonly autoFocus?: string;
  /**
   * The newest draft. A line cell kept from an older render (`DocLines` `cellDeps`) writes onto this, not onto the draft of
   * the render that made it, so a change to another row in between is not undone.
   */
  readonly latest?: () => CatalogDraft;
}

export interface FieldKit {
  /** The accounting dimensions in use (empty when the company has the feature off): the cells of the "Chiều kế toán" fold. */
  readonly dimensions: readonly DimensionDefinition[];
  /** The company has the dimensions on: the project cell of a line shows with them (ERPNext's section of accounting dimensions). */
  readonly projectOn: boolean;
  readonly values: Readonly<Record<string, string>>;
  readonly field: (name: string) => DescribedField | undefined;
  readonly lineField: (
    table: LineTable,
    name: string,
  ) => DescribedField | undefined;
  /** Whether a head field's rules let it show now. */
  readonly shown: (name: string) => boolean;
  readonly required: (name: string) => boolean;
  readonly set: (name: string, value: string) => void;
  /** A head cell of the grid, or `null` when its rules hide it. */
  readonly head: (
    name: string,
    options?: {
      readonly span?: 1 | 2 | 4;
      readonly sub?: ReactNode;
      readonly hint?: ReactNode;
      readonly note?: ReactNode;
      readonly info?: ReactNode;
      readonly trailing?: ReactNode;
      /** The cell's name when it is not the field's title: a dimension is called by its own name. */
      readonly label?: string;
      /** A problem the form knows that the server's list does not (the rate of a day that has none). */
      readonly error?: string;
      /** A link's closed box shows this many lines of its name at most (1 in the band above the tabs, rule 22). */
      readonly clamp?: 1 | 2 | 3;
      /** A text box one line high (it grows with what is typed), like the inputs beside it. */
      readonly oneLine?: boolean;
      /** The closed box's own text for a link, when the catalog's full name would be cut ("Chọn địa điểm" for "địa điểm kinh doanh"). */
      readonly emptyText?: string;
    },
  ) => ReactNode;
  /** A yes/no head field as a switch in a cell. */
  readonly headSwitch: (
    name: string,
    options?: { readonly span?: 1 | 2 | 4; readonly label?: string },
  ) => ReactNode;
  /** The bare control of a head field (no `DocField` around it). */
  readonly headControl: (
    name: string,
    id?: string,
    label?: string,
  ) => ReactNode;
  /** The bare control of one cell of a line row; `null` for a field the table does not have. */
  readonly cell: (
    table: LineTable,
    row: LineDraft,
    name: string,
    index: number,
    options?: {
      readonly last?: boolean;
      readonly bare?: boolean;
      readonly readOnly?: boolean;
      /** The cell's name when it is not the field's title: the column's heading. */
      readonly label?: string;
      /** How many lines a chosen record may take in the closed box (a unit in a card: two, a table: one, its column fits it). */
      readonly clamp?: 1 | 2 | 3;
    },
  ) => ReactNode;
  /** A line cell inside a labelled `DocField`, for the strip under a row. */
  readonly stripCell: (
    table: LineTable,
    row: LineDraft,
    name: string,
    index: number,
    options?: {
      readonly span?: 1 | 2 | 4;
      readonly label?: string;
      /** What an empty cell says: the value the head gives it. */
      readonly emptyText?: string;
      /** A cell the person reads and does not type (the asset category the item gives the row). */
      readonly readOnly?: boolean;
    },
  ) => ReactNode;
  /**
   * A line cell as a detail of the line (`DocLines` `renderDetails`): an input (`edit`, in the panel) while the form edits,
   * its value as text (`info`) while the invoice reads or `readOnly` is given. `null` when the type has no such field.
   */
  readonly detail: (
    table: LineTable,
    row: LineDraft,
    name: string,
    index: number,
    options?: {
      readonly label?: string;
      readonly emptyText?: string;
      readonly readOnly?: boolean;
      /** The panel's group for an input ("Tài khoản và thuế"). */
      readonly group?: string;
      /** The input takes the whole row of its group (a long text), not half. */
      readonly wide?: boolean;
    },
  ) => DocDetail | null;
  /** A cell that is only read, as text: `null` when it holds nothing. */
  readonly info: (
    table: LineTable,
    row: LineDraft,
    name: string,
  ) => DocDetail | null;
  readonly setCell: (
    table: LineTable,
    rowKey: string,
    name: string,
    value: string,
  ) => void;
  readonly setCells: (
    table: LineTable,
    rowKey: string,
    patch: Readonly<Record<string, string>>,
  ) => void;
}

/**
 * The kit of one form: bound to the draft, it answers "the cell of this head field", "the control of this line cell". The
 * values are read and written through `onChange`, which the invoice engine owns (the figures follow every change).
 */
export function useFieldKit(options: FieldKitOptions): FieldKit {
  // B17: while Accounts Settings does not allow stale rates, the rate cell is locked (`erpnext.stale_rate_allowed`).
  const rateLocked = useRateLocked(options.kind.key === 'purchase');
  const {
    kind,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
    parent,
    autoFocus,
    latest,
  } = options;
  const { t, i18n } = useTranslation();
  const noun = useCatalogNoun();
  const {
    active: dimensions,
    enabled: projectOn,
    isCell: isDimension,
  } = useDimensions();
  const values = draft.values;
  const config = checkConfigOf(kind);
  const head = kind.key === 'sales' ? SALES_HEAD : PURCHASE_HEAD;
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const scope = { values, parent };
  const lineOf = (key: string) =>
    description.lines.find((line) => line.key === key);

  const shown = (name: string): boolean => {
    const rule: Rule | undefined =
      name === 'additionalDiscountAccount'
        ? DISCOUNT_BLOCK.depends?.[name]
        : config.depends?.[name];
    return holds(rule, scope, true);
  };
  const required = (name: string): boolean =>
    Boolean(byName.get(name)?.required) ||
    holds(config.mandatory?.[name], scope) ||
    holds(head.expected?.[name], scope) ||
    (name === 'additionalDiscountAccount' &&
      holds(DISCOUNT_BLOCK.mandatory?.[name], scope));
  const locked = (name: string): boolean =>
    holds(config.readOnlyWhen?.[name], scope);

  const set = (name: string, value: string): void => {
    if (!onChange) return;
    const now = latest?.() ?? draft;
    const next = { ...now.values, [name]: value };
    for (const dependent of byName.values())
      if (dependent.dynamicLink?.typeField === name) next[dependent.name] = '';
    onChange({ ...now, values: next });
  };

  /** Several cells of one row at once (a sale row's card brings its two values with it). */
  const setCells = (
    table: LineTable,
    rowKey: string,
    patch: Readonly<Record<string, string>>,
  ): void => {
    if (!onChange) return;
    const now = latest?.() ?? draft;
    onChange({
      ...now,
      lines: {
        ...now.lines,
        [table]: (now.lines[table] ?? []).map((row) =>
          row.key === rowKey
            ? { ...row, values: { ...row.values, ...patch } }
            : row,
        ),
      },
    });
  };
  const setCell = (
    table: LineTable,
    rowKey: string,
    name: string,
    value: string,
  ): void => setCells(table, rowKey, { [name]: value });

  const choices = (field: DescribedField) =>
    (field.options ?? []).map((option) => ({
      value: option.value,
      label: t(option.title),
    }));

  /** The control for one field, whichever the table, with the value and the way to write it. */
  const control = (
    field: DescribedField,
    options2: {
      readonly id: string;
      readonly value: string;
      readonly write: (value: string) => void;
      readonly unit?: CellUnit;
      readonly source: string;
      readonly readOnly: boolean;
      readonly invalid: boolean;
      readonly clearable: boolean;
      readonly noCreate: boolean;
      readonly bare: boolean;
      readonly label: string;
      readonly last?: boolean;
      readonly autoFocus?: boolean;
      readonly describedBy?: string;
      /** A link cell of a table: its closed box shows at most this many lines (the rest is the tooltip). */
      readonly clamp?: 1 | 2 | 3;
      /** A narrow box (a unit): little padding, the arrow close to the edge. */
      readonly narrow?: boolean;
      /** A cell of a table: the column heading says the unit, so the box does not repeat "VND". */
      readonly compact?: boolean;
      readonly emptyText?: string;
    },
  ): ReactNode => {
    const {
      id,
      value,
      write,
      unit,
      source,
      readOnly,
      invalid,
      clearable,
      noCreate,
      bare,
      label,
      last,
    } = options2;
    // B17: the currency is a choice among the switched-on currencies; the rate is a number with its decimals.
    if (field.name === 'currency' && !options2.compact)
      return (
        <CurrencyField
          id={id}
          label={label}
          value={value}
          invalid={invalid}
          describedBy={options2.describedBy}
          disabled={readOnly}
          clearable={false}
          onChange={write}
        />
      );
    if (field.name === 'conversionRate' && !options2.compact)
      return (
        <NumberCell
          id={id}
          value={value}
          onChange={write}
          unit='number'
          label={label}
          invalid={invalid}
          readOnly={readOnly || rateLocked}
          className='pointer-coarse:h-11'
        />
      );
    if (isDimension(field.name)) {
      return (
        <DimensionPicker
          fieldname={field.name}
          label={label}
          voucherType={kind.type}
          id={id}
          value={value}
          onChange={write}
          disabled={readOnly}
          invalid={invalid}
          clearable={clearable}
          describedBy={options2.describedBy}
          bare={bare}
          emptyText={options2.emptyText}
        />
      );
    }
    if (field.type === 'catalog' && field.catalog) {
      const target = field.catalog as CatalogKey;
      return (
        <LinkPicker
          target={target}
          id={id}
          label={label}
          noun={noun(target)}
          emptyText={options2.emptyText}
          source={source}
          noCreate={noCreate}
          value={value || null}
          selected={value ? refs?.[target]?.[value] : undefined}
          onChange={(next) => write(next ?? '')}
          icon={CATALOG_ICONS[target]}
          tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          disabled={readOnly}
          clearable={clearable}
          invalid={invalid}
          describedBy={options2.describedBy}
          bare={bare}
          clamp={options2.clamp}
          triggerClassName={
            options2.narrow
              ? 'px-1.5 pr-5 [&>svg]:right-1 pointer-coarse:pr-8'
              : undefined
          }
          defaultOpen={options2.autoFocus}
        />
      );
    }
    if (field.type === 'choice')
      return (
        <ChoiceField
          id={id}
          label={label}
          value={value}
          options={choices(field)}
          invalid={invalid}
          describedBy={options2.describedBy}
          disabled={readOnly}
          clearable={clearable}
          onChange={write}
        />
      );
    if (field.type === 'date')
      return (
        <DatePicker
          id={id}
          label={label}
          placeholder={t('accountingInvoice.doc.datePlaceholder')}
          value={value}
          disabled={readOnly}
          clearable={clearable}
          onChange={write}
          className={cn(invalid && 'rounded-lg border border-destructive')}
        />
      );
    if (field.type === 'text')
      return (
        <Textarea
          id={id}
          rows={options2.compact ? 1 : 2}
          // A cell of a line table is one line high like the inputs beside it (it grows with what is typed); a form field is two.
          className={cn(
            options2.compact
              ? 'min-h-8 py-1 pointer-coarse:min-h-11 pointer-coarse:py-2.5'
              : 'min-h-14',
            invalid && DOC_INVALID_CLASS,
          )}
          maxLength={field.maxLength}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={options2.describedBy}
          value={value}
          onChange={(event) => write(event.target.value)}
        />
      );
    if (unit === 'money' && !bare)
      return (
        <MoneyInput
          id={id}
          value={value}
          onChange={write}
          invalid={invalid}
          describedBy={options2.describedBy}
          label={label}
          readOnly={readOnly}
          suffixClassName={options2.compact ? 'hidden' : undefined}
        />
      );
    if (unit === 'percent' && !bare)
      return (
        <PercentInput
          id={id}
          value={value}
          onChange={write}
          invalid={invalid}
          describedBy={options2.describedBy}
          label={label}
          readOnly={readOnly}
        />
      );
    if (unit === 'count')
      return (
        <CountInput
          id={id}
          value={value}
          onChange={write}
          invalid={invalid}
          describedBy={options2.describedBy}
          label={label}
          readOnly={readOnly}
        />
      );
    if (unit)
      return (
        <NumberCell
          id={id}
          value={value}
          onChange={write}
          unit={unit}
          label={label}
          invalid={invalid}
          readOnly={readOnly}
          last={last}
        />
      );
    return (
      <Input
        id={id}
        aria-label={label}
        autoComplete='off'
        maxLength={field.maxLength}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
        aria-describedby={options2.describedBy}
        className={cn(invalid && DOC_INVALID_CLASS)}
        value={value}
        onChange={(event) => write(event.target.value)}
      />
    );
  };

  const headControl = (
    name: string,
    id = idOf(idPrefix, name),
    named?: string,
    clamp?: 1 | 2 | 3,
    oneLine?: boolean,
    emptyText?: string,
  ): ReactNode => {
    const field = byName.get(name);
    if (!field) return null;
    const label = named ?? t(field.title);
    const unit: CellUnit | undefined = name.endsWith('Percentage')
      ? 'percent'
      : ['discountAmount', 'paidAmount', 'writeOffAmount'].includes(name)
        ? 'money'
        : name === 'customsExchangeRate'
          ? 'number'
          : undefined;
    return control(field, {
      id,
      value: values[name] ?? '',
      write: (value) => set(name, value),
      unit,
      source: `documents/${kind.type}/options/${name}`,
      readOnly: !onChange || locked(name),
      invalid: Boolean(problems[name]),
      clearable: !required(name),
      noCreate: false,
      bare: false,
      label,
      autoFocus: autoFocus === name,
      describedBy: problems[name] ? `${id}-error` : undefined,
      ...(clamp ? { clamp } : {}),
      ...(oneLine ? { compact: true } : {}),
      ...(emptyText ? { emptyText } : {}),
    });
  };

  const kit: FieldKit = {
    values,
    field: (name) => byName.get(name),
    lineField: (table, name) =>
      lineOf(table)?.fields.find((field) => field.name === name),
    shown,
    required,
    set,
    setCell,
    setCells,
    headControl,
    dimensions,
    projectOn,
    head: (name, extra = {}) => {
      const field = byName.get(name);
      if (!field || !shown(name)) return null;
      const id = idOf(idPrefix, name);
      return (
        <DocField
          key={name}
          name={name}
          label={extra.label ?? t(field.title)}
          required={required(name)}
          htmlFor={id}
          span={extra.span}
          sub={extra.sub}
          hint={extra.hint ?? extra.note}
          info={extra.info}
          trailing={extra.trailing}
          error={problems[name] ?? extra.error}
        >
          {headControl(
            name,
            id,
            extra.label,
            extra.clamp,
            extra.oneLine,
            extra.emptyText,
          )}
        </DocField>
      );
    },
    headSwitch: (name, extra = {}) => {
      const field = byName.get(name);
      if (!field || !shown(name)) return null;
      return (
        <DocSwitchField
          key={name}
          name={name}
          span={extra.span}
          label={extra.label ?? t(field.title)}
          checked={values[name] === 'true'}
          disabled={!onChange || locked(name)}
          onCheckedChange={(next) => set(name, next ? 'true' : 'false')}
        />
      );
    },
    cell: (table, row, name, index, extra = {}) => {
      const field = lineOf(table)?.fields.find((item) => item.name === name);
      if (!field) return null;
      // A screen may name a cell by its column's heading (the tax table's `rate` is "Thuế suất", not the field's "Đơn giá").
      const label = `${extra.label ?? t(field.title)} ${index + 1}`;
      const id = idOf(idPrefix, `${table}-${row.key}-${name}`);
      const problem = problems[`lines.${table}.${index}.${name}`];
      const unit = cellUnit(table, name, row.values);
      const readOnly = !onChange || extra.readOnly === true;
      // A yes/no column is a tick box, not a box that says "true".
      if (field.type === 'boolean')
        return (
          <span className='flex min-h-8 items-center pl-0.5'>
            <Checkbox
              id={id}
              aria-label={label}
              checked={row.values[name] === 'true'}
              disabled={readOnly}
              onCheckedChange={(next) =>
                setCell(table, row.key, name, next === true ? 'true' : 'false')
              }
            />
          </span>
        );
      return control(field, {
        id,
        value: row.values[name] ?? '',
        write: (value) => setCell(table, row.key, name, value),
        unit,
        source: `documents/${kind.type}/options/${table}.${name}`,
        readOnly,
        invalid: Boolean(problem),
        // A tax row's account is always there (the row means nothing without it), so no clear button takes room from its name.
        clearable:
          name !== 'itemCode' && name !== 'uom' && name !== 'accountHead',
        noCreate: true,
        compact: true,
        bare: extra.bare ?? false,
        // An item's name gets three lines (a long name such as "Laptop Dell Inspiron 15 3520" is read whole, else by the tooltip); a
        // unit is one short word, in a box with little padding at every width (a card too).
        // In a table cell (`bare`) the name wraps whole, whatever its length: a three-line clamp still cut a 40-letter name in the narrow
        // name column (ui-audit rule 29, 2026-12-21).
        clamp:
          extra.clamp ??
          (name === 'uom'
            ? 1
            : name === 'itemCode'
              ? extra.bare
                ? undefined
                : 3
              : 2),
        narrow: name === 'uom',
        label,
        last: extra.last,
        describedBy: problem ? `${id}-error` : undefined,
      });
    },
    stripCell: (table, row, name, index, extra = {}) => {
      const field = lineOf(table)?.fields.find((item) => item.name === name);
      if (!field) return null;
      const id = idOf(idPrefix, `${table}-${row.key}-${name}`);
      const problem = problems[`lines.${table}.${index}.${name}`];
      const unit = cellUnit(table, name, row.values);
      const readOnly = !onChange || extra.readOnly === true;
      const needed =
        holds(config.lineRules?.[table]?.mandatory?.[name], {
          values: row.values,
          parent: { ...values, ...parent },
        }) ||
        holds(config.lineRules?.[table]?.expected?.[name], {
          values: row.values,
          parent: { ...values, ...parent },
        });
      void i18n;
      // B20-3: a sale row's card is picked from the cards of the row's item, and brings what it is worth now with it.
      if (table === 'items' && name === 'asset')
        return (
          <DocField
            key={name}
            name={`${table}.${index}.${name}`}
            label={extra.label ?? t(field.title)}
            htmlFor={id}
            span={extra.span}
            error={problem}
          >
            <InvoiceAssetCell
              id={id}
              label={extra.label ?? t(field.title)}
              value={row.values.asset ?? ''}
              item={row.values.itemCode ?? ''}
              invalid={Boolean(problem)}
              disabled={readOnly}
              exclude={(draft.lines.items ?? [])
                .filter((other) => other.key !== row.key)
                .map((other) => other.values.asset ?? '')}
              onPick={(card) =>
                setCells(table, row.key, {
                  asset: card?.id ?? '',
                  assetGrossValue: card?.totalAssetCost ?? '',
                  assetValueAfterDepreciation:
                    card?.valueAfterDepreciation ?? '',
                })
              }
            />
          </DocField>
        );
      // P5: the composite card a purchase row gathers cost for (purchase_invoice.js `set_query("wip_composite_asset")`: composite, draft).
      if (table === 'items' && name === 'wipCompositeAsset')
        return (
          <DocField
            key={name}
            name={`${table}.${index}.${name}`}
            label={extra.label ?? t(field.title)}
            htmlFor={id}
            span={extra.span}
            error={problem}
          >
            <InvoiceAssetCell
              id={id}
              label={extra.label ?? t(field.title)}
              value={row.values.wipCompositeAsset ?? ''}
              item=''
              scope='compositeDraft'
              invalid={Boolean(problem)}
              disabled={readOnly}
              exclude={[]}
              onPick={(card) =>
                setCell(table, row.key, 'wipCompositeAsset', card?.id ?? '')
              }
            />
          </DocField>
        );
      // A yes/no cell of a row (the deferral switch) is a switch with its own label, not a box that says "true".
      if (field.type === 'boolean')
        return (
          <DocSwitchField
            key={name}
            name={`${table}.${index}.${name}`}
            span={extra.span}
            label={extra.label ?? t(field.title)}
            checked={row.values[name] === 'true'}
            disabled={readOnly}
            onCheckedChange={(next) =>
              setCell(table, row.key, name, next ? 'true' : 'false')
            }
          />
        );
      return (
        <DocField
          key={name}
          name={`${table}.${index}.${name}`}
          label={extra.label ?? t(field.title)}
          required={needed}
          htmlFor={id}
          span={extra.span}
          error={problem}
        >
          {control(field, {
            id,
            value: row.values[name] ?? '',
            write: (value) => setCell(table, row.key, name, value),
            unit,
            source: `documents/${kind.type}/options/${table}.${name}`,
            readOnly,
            invalid: Boolean(problem),
            clearable: !needed,
            noCreate: true,
            bare: false,
            label: extra.label ?? t(field.title),
            emptyText: extra.emptyText,
            describedBy: problem ? `${id}-error` : undefined,
          })}
        </DocField>
      );
    },
    info: (table, row, name) => {
      const field = lineOf(table)?.fields.find((item) => item.name === name);
      if (!field) return null;
      const value = row.values[name] ?? '';
      if (!value) return null;
      const unit = cellUnit(table, name, row.values);
      return {
        key: name,
        label: t(field.title),
        kind: 'info',
        // A catalog record the page holds no name for (a new draft's item group) is read once, never shown as its id.
        value:
          field.type === 'catalog' &&
          field.catalog &&
          !refs?.[field.catalog]?.[value] ? (
            <CatalogText type={field.catalog} id={value} />
          ) : (
            readText(field, value, unit, i18n.language, t, refs)
          ),
      };
    },
    detail: (table, row, name, index, extra = {}) => {
      const field = lineOf(table)?.fields.find((item) => item.name === name);
      if (!field) return null;
      const label = extra.label ?? t(field.title);
      if (!onChange || extra.readOnly === true) {
        // The same text as `info`: a catalog record whose name the page does not hold yet (the category of the item just picked on a
        // purchase row) is read once by `CatalogText`, never shown as its id. Reading it with `readText` here gave the id, which the
        // line popup leaves out as raw, so "Nhóm tài sản" never showed on a fixed-asset row.
        const said = kit.info(table, row, name);
        return said
          ? { ...said, label }
          : { key: name, label, kind: 'info', value: '' };
      }
      const node = kit.stripCell(table, row, name, index, extra);
      return node
        ? {
            key: name,
            label,
            kind: 'edit',
            group: extra.group,
            node,
            wide: extra.wide,
          }
        : null;
    },
  };
  return kit;
}

/** A key handler for a text box in a cell that wants Enter to leave it (a note box keeps Enter for a new line). */
export const enterLeaves = (event: KeyboardEvent<HTMLInputElement>): void => {
  if (event.key === 'Enter') event.currentTarget.blur();
};
