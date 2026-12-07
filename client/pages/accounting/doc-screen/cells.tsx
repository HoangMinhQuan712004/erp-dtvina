import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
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
} from '#components/document-form';
import { Input } from '#components/ui/input';
import { dayText, dayTimeText } from '#lib/day-text';
import { Textarea } from '#components/ui/textarea';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
} from '../../catalogs/config.js';
import { formatAmount, type CatalogDraft } from '../../catalogs/form-model.js';
import { ChoiceField, PercentInput } from '../../catalogs/inputs.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { CurrencyField } from '../../catalogs/currency-field.js';
import { DimensionPicker } from '../dimensions/dimension-picker.js';
import { DimensionValueName } from '../dimensions/dimension-value-name.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { NumberCell } from '../invoices/number-cell.js';
import { useCatalogNoun } from '../../catalogs/noun.js';

/** What a cell of a screen's head may be told beyond the field's own description. */
export interface CellOptions {
  readonly span?: 1 | 2 | 4;
  readonly required?: boolean;
  /** The value is shown but not typed (a figure the server works out, or a field a rule locks). */
  readonly readOnly?: boolean;
  /** `currency` is a choice among the switched-on currencies; `rate` a number with its decimals (B17). */
  /** A problem the form knows that the server's list does not (the rate of a day that has none). */
  readonly error?: string;
  readonly unit?: 'money' | 'percent' | 'currency' | 'rate';
  readonly label?: string;
  readonly hint?: ReactNode;
  readonly sub?: ReactNode;
  readonly info?: ReactNode;
  /** Run after the value is written: another cell follows it (a type fills the fee). */
  readonly after?: (value: string, option?: { readonly name: string }) => void;
  readonly clearable?: boolean;
  readonly rows?: number;
  /** Reading: draw the cell although it has no value (a cell that is the answer itself, such as a total). */
  readonly keepEmpty?: boolean;
  /** A catalog link shows its name on this many lines at most (the band above the tabs keeps one: rule 37). */
  readonly clamp?: 1 | 2;
}

export interface ScreenCells {
  readonly values: Readonly<Record<string, string>>;
  readonly set: (name: string, value: string) => void;
  /** Writes several cells at once (one change, so a type that fills three cells is one edit). */
  readonly setMany: (patch: Readonly<Record<string, string>>) => void;
  readonly field: (name: string) => DescribedField | undefined;
  readonly label: (name: string) => string;
  /** A labelled cell of the grid, or `null` when the type has no such field. */
  readonly head: (name: string, options?: CellOptions) => ReactNode;
  /** A yes/no cell as a switch. */
  readonly headSwitch: (name: string, options?: CellOptions) => ReactNode;
  /** The bare control (no label), for a cell inside a table. */
  readonly control: (
    name: string,
    options?: CellOptions & {
      readonly id?: string;
      readonly compact?: boolean;
    },
  ) => ReactNode;
}

/**
 * The cells of a B13 document's head: one place that turns a field of the type's description into the control that edits it
 * (a catalog link, a choice, a date, an amount, a percent, a note) inside the frame's own cell, with the star, the error and the
 * hint. The screens only say which fields go where; the rules of which cell shows are theirs.
 */
export function useScreenCells({
  typeKey,
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
}: {
  readonly typeKey: string;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
}): ScreenCells {
  const { t, i18n } = useTranslation();
  const { isCell: isDimension } = useDimensions();
  const noun = useCatalogNoun();
  const values = draft.values;
  const byName = new Map(description.fields.map((item) => [item.name, item]));
  const idOf = (name: string): string => `${idPrefix}-${name}`;
  const write = (patch: Readonly<Record<string, string>>): void =>
    onChange?.({ ...draft, values: { ...values, ...patch } });
  const label = (name: string): string => {
    const found = byName.get(name);
    return found ? t(found.title) : name;
  };

  const control = (
    name: string,
    options: CellOptions & {
      readonly id?: string;
      readonly compact?: boolean;
    } = {},
  ): ReactNode => {
    const found = byName.get(name);
    if (!found) return null;
    const id = options.id ?? idOf(name);
    const value = values[name] ?? '';
    const readOnly = options.readOnly === true;
    const invalid = Boolean(problems[name]);
    const describedBy = invalid ? `${id}-error` : undefined;
    const name2 = options.label ?? t(found.title);
    // An accounting dimension: the values come from the catalog the dimension names, and a saved value reads as that record's name,
    // never as its id.
    const dimension = isDimension(name);
    if (dimension && !onChange)
      return (
        <p
          id={id}
          className='flex min-h-8 items-center text-sm leading-5 break-words'
        >
          <DimensionValueName
            fieldname={name}
            voucherType={typeKey}
            value={value}
          />
        </p>
      );
    if (dimension)
      return (
        <DimensionPicker
          fieldname={name}
          label={name2}
          voucherType={typeKey}
          id={id}
          value={value}
          // Not `put`: that is declared below this early return, and the picker would call it before it exists.
          onChange={(next) => {
            write({ [name]: next });
            options.after?.(next);
          }}
          disabled={readOnly}
          invalid={invalid}
          clearable={options.clearable ?? true}
          describedBy={describedBy}
          {...(options.clamp ? { clamp: options.clamp } : {})}
        />
      );
    if (!onChange) {
      // Reading: the value as words, not a disabled box.
      const target = found.catalog as CatalogKey | undefined;
      const shown =
        found.type === 'catalog' && target
          ? (() => {
              // An account reads "112 Tiền gửi", number first, a space between (owner rule), as everywhere else.
              const ref = refs?.[target]?.[value];
              return ref?.number
                ? `${ref.number} ${ref.name}`
                : (ref?.name ?? value);
            })()
          : found.type === 'choice'
            ? (() => {
                const option = found.options?.find(
                  (item) => item.value === value,
                );
                return option ? t(option.title) : value;
              })()
            : found.type === 'datetime' && value
              ? dayTimeText(value)
              : found.type === 'date' && value
                ? dayText(value)
                : options.unit === 'money' && value
                  ? formatAmount(value, i18n.language)
                  : options.unit === 'percent' && value
                    ? `${formatAmount(value, i18n.language)}%`
                    : value;
      return (
        <p
          id={id}
          className={cn(
            // A value that wraps keeps the normal line height (20px); a single line is centred in the 32px row (UI review 2026-12-07).
            'flex min-h-8 items-center text-sm leading-5 break-words',
            found.type === 'text' && 'leading-6 whitespace-pre-wrap',
          )}
        >
          {shown || '—'}
        </p>
      );
    }
    const put = (next: string, option?: { readonly name: string }): void => {
      write({ [name]: next });
      options.after?.(next, option);
    };
    if (found.type === 'catalog' && found.catalog) {
      const target = found.catalog as CatalogKey;
      return (
        <LinkPicker
          target={target}
          id={id}
          label={name2}
          noun={noun(target)}
          source={`documents/${typeKey}/options/${name}`}
          noCreate
          value={value || null}
          selected={value ? refs?.[target]?.[value] : undefined}
          onChange={(next, option) => put(next ?? '', option)}
          icon={CATALOG_ICONS[target]}
          tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          disabled={readOnly}
          clearable={options.clearable ?? !found.required}
          {...(options.clamp ? { clamp: options.clamp } : {})}
          invalid={invalid}
          describedBy={describedBy}
        />
      );
    }
    if (found.type === 'choice')
      return (
        <ChoiceField
          id={id}
          label={name2}
          value={value}
          options={(found.options ?? []).map((option) => ({
            value: option.value,
            label: t(option.title),
          }))}
          invalid={invalid}
          describedBy={describedBy}
          disabled={readOnly}
          onChange={(next) => put(next)}
        />
      );
    if (found.type === 'date')
      return (
        <DatePicker
          id={id}
          label={name2}
          placeholder={t('datePicker.placeholder')}
          value={value}
          disabled={readOnly}
          clearable={!found.required}
          onChange={(next) => put(next)}
          className={cn(invalid && 'rounded-lg border border-destructive')}
        />
      );
    if (found.type === 'text')
      return (
        <Textarea
          id={id}
          rows={options.rows ?? 3}
          // Rule 37: a free-text field of a draft's band is one line (32px) when empty and grows while typing, up to four lines.
          className={cn(
            options.rows === 1
              ? 'max-h-28 min-h-8 resize-none py-1 pointer-coarse:min-h-11'
              : 'min-h-16',
            invalid && DOC_INVALID_CLASS,
          )}
          maxLength={found.maxLength}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) => put(event.target.value)}
        />
      );
    if (options.unit === 'currency')
      return (
        <CurrencyField
          id={id}
          label={name2}
          value={value}
          invalid={invalid}
          describedBy={describedBy}
          disabled={readOnly}
          clearable={false}
          onChange={(next) => put(next)}
        />
      );
    if (options.unit === 'rate') {
      const number = (
        <NumberCell
          id={id}
          value={value}
          onChange={(next) => put(next)}
          unit='number'
          label={name2}
          invalid={invalid}
          readOnly={readOnly}
          className={cn('pointer-coarse:h-11', readOnly && 'bg-muted/40 pl-8')}
        />
      );
      // A figure the server works out or a rule locks wears a padlock (rule 32).
      return readOnly ? (
        <div className='relative'>
          {number}
          <Lock
            data-slot='lock'
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
          />
        </div>
      ) : (
        number
      );
    }
    if (options.unit === 'money')
      return (
        <MoneyInput
          id={id}
          value={value}
          onChange={(next) => put(next)}
          invalid={invalid}
          describedBy={describedBy}
          label={name2}
          readOnly={readOnly}
          suffixClassName={options.compact ? 'hidden' : undefined}
        />
      );
    if (options.unit === 'percent')
      return (
        <PercentInput
          id={id}
          value={value}
          onChange={(next) => put(next)}
          invalid={invalid}
          describedBy={describedBy}
          label={name2}
          readOnly={readOnly}
        />
      );
    const input = (
      <Input
        id={id}
        aria-label={name2}
        autoComplete='off'
        maxLength={found.maxLength}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          invalid && DOC_INVALID_CLASS,
          readOnly && 'bg-muted/40 pr-8',
        )}
        value={value}
        onChange={(event) => put(event.target.value)}
      />
    );
    // A cell the server fills or a rule locks wears a padlock (rule 32).
    return readOnly ? (
      <div className='relative'>
        {input}
        <Lock
          data-slot='lock'
          aria-hidden
          className='pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
        />
      </div>
    ) : (
      input
    );
  };

  return {
    values,
    set: (name, value) => write({ [name]: value }),
    setMany: write,
    field: (name) => byName.get(name),
    label,
    control,
    head: (name, options = {}) => {
      const found = byName.get(name);
      if (!found) return null;
      const id = idOf(name);
      // Reading hides what has no value (owner rule): no "—" cell, no label over nothing.
      if (!onChange && !(values[name] ?? '').trim() && !options.keepEmpty)
        return null;
      return (
        <DocField
          key={name}
          name={name}
          label={options.label ?? t(found.title)}
          // The asterisk is for a cell being filled: a record that is only read has nothing left to ask.
          required={onChange ? (options.required ?? found.required) : false}
          view={!onChange}
          htmlFor={id}
          span={options.span}
          sub={options.sub}
          hint={options.hint}
          info={options.info}
          error={problems[name] ?? options.error}
        >
          {control(name, options)}
        </DocField>
      );
    },
    headSwitch: (name, options = {}) => {
      const found = byName.get(name);
      if (!found) return null;
      // A switch that is off says nothing when the record is only read.
      if (!onChange && values[name] !== 'true') return null;
      return (
        <DocSwitchField
          key={name}
          name={name}
          span={options.span}
          label={options.label ?? t(found.title)}
          checked={values[name] === 'true'}
          disabled={!onChange || options.readOnly === true}
          onCheckedChange={(next) => {
            write({ [name]: next ? 'true' : 'false' });
            options.after?.(next ? 'true' : 'false');
          }}
        />
      );
    },
  };
}
