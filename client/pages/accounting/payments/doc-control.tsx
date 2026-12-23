import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { numberInputProps } from '#components/document-form';
import type { CatalogRefs, DescribedField } from '#components/document-list';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
} from '../../catalogs/config.js';
import { ChoiceField, PercentInput } from '../../catalogs/inputs.js';
import { DynamicLinkPicker } from '../../catalogs/dynamic-link.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { MoneyInput } from '../../catalogs/money-input.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useCatalogNoun } from '../../catalogs/noun.js';
import { DimensionPicker } from '../dimensions/dimension-picker.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { PAYMENT_TYPE } from './kinds.js';

/**
 * One control of the payment entry, by what its field is: a catalog link is a picker (that wraps a long name instead of
 * cutting it), a fixed choice a select, a date a date picker, a figure an amount box, a note a text area. The head's cells
 * and the cells of the three line tables are drawn by this one function, so the same field is the same control wherever it
 * stands (docs/design/accounting-ui.md, "Làm lại 2").
 */
export interface DocControlProps {
  readonly field: DescribedField;
  /** The line table the field is a cell of; none for a field of the head. */
  readonly line?: string;
  readonly id: string;
  /** The field's name as a person reads it (the control's accessible name). */
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The values of the head, for a dynamic link (the party) and the account types. */
  readonly head: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly clearable?: boolean;
  readonly money?: boolean;
  readonly percent?: boolean;
  /** A text field of a band above the tabs (rule 37): one line of 32px when empty, growing with the text up to four lines. */
  readonly oneLine?: boolean;
  /** A catalog link's closed box shows at most this many lines of its name (the rest is the tooltip); 1 in the band (rule 22). */
  readonly clamp?: 1 | 2 | 3;
  readonly pickQuery?: Readonly<Record<string, string>>;
  readonly autoFocus?: boolean;
  readonly className?: string;
  /** A cell of a table: no frame until hovered. */
  readonly bare?: boolean;
  readonly placeholder?: string;
  /** As `CatalogPicker.nameAs`, for a catalog field. */
  readonly nameAs?: (name: string) => string;
  /** The document type the field belongs to (its option endpoints); the payment entry unless another screen borrows the control. */
  readonly docType?: string;
}

export function DocControl({
  field,
  line,
  id,
  label,
  value,
  onChange,
  head,
  refs,
  invalid = false,
  describedBy,
  disabled = false,
  clearable = true,
  money = false,
  percent = false,
  oneLine = false,
  clamp,
  pickQuery,
  autoFocus,
  className,
  bare,
  placeholder,
  nameAs,
  docType = PAYMENT_TYPE,
}: DocControlProps): ReactElement {
  const { t } = useTranslation();
  const noun = useCatalogNoun();
  const { isCell } = useDimensions();
  const name = line ? `${line}.${field.name}` : field.name;
  // A dimension cell: the values come from the catalog the dimension names (`accounting/dimensions/:fieldname/options`).
  if (isCell(field.name))
    return (
      <DimensionPicker
        fieldname={field.name}
        label={label}
        voucherType={docType}
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        invalid={invalid}
        clearable={clearable}
        describedBy={describedBy}
        bare={bare}
        emptyText={placeholder}
      />
    );
  if (field.dynamicLink)
    return (
      <DynamicLinkPicker
        id={id}
        label={label}
        type={docType}
        field={name}
        target={head[field.dynamicLink.typeField] ?? ''}
        value={value}
        invalid={invalid}
        describedBy={describedBy}
        onChange={onChange}
        bare={bare}
        {...(clamp ? { clamp } : {})}
      />
    );
  if (field.type === 'catalog' && field.catalog) {
    const target = field.catalog as CatalogKey;
    return (
      <LinkPicker
        target={target}
        id={id}
        label={label}
        noun={noun(target)}
        source={`documents/${docType}/options/${name}`}
        query={pickQuery}
        value={value || null}
        selected={value ? refs?.[target]?.[value] : undefined}
        onChange={(next) => onChange(next ?? '')}
        icon={CATALOG_ICONS[target]}
        tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
        clearable={clearable}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        bare={bare}
        placeholder={placeholder}
        className={className}
        {...(nameAs ? { nameAs } : {})}
        {...(clamp ? { clamp } : {})}
      />
    );
  }
  if (field.type === 'choice')
    return (
      <ChoiceField
        id={id}
        label={label}
        value={value}
        options={(field.options ?? []).map((option) => ({
          value: option.value,
          label: t(option.title),
        }))}
        invalid={invalid}
        describedBy={describedBy}
        disabled={disabled}
        clearable={clearable}
        className={className}
        placeholder={placeholder}
        onChange={onChange}
      />
    );
  if (field.type === 'date')
    return (
      <DatePicker
        id={id}
        label={label}
        value={value}
        disabled={disabled}
        clearable={clearable}
        placeholder={t('datePicker.placeholder')}
        onChange={onChange}
        className={className}
      />
    );
  if (money)
    return (
      <MoneyInput
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        invalid={invalid}
        describedBy={describedBy}
        autoFocus={autoFocus}
        readOnly={disabled}
        placeholder={placeholder}
        // A cell of a line table: the column says the currency, and the room goes to the 12 digits of a figure.
        suffixClassName={line ? 'hidden' : undefined}
      />
    );
  if (percent)
    return (
      <PercentInput
        id={id}
        label={label}
        value={value}
        onChange={onChange}
        invalid={invalid}
        describedBy={describedBy}
        readOnly={disabled}
      />
    );
  if (field.type === 'text')
    return (
      <Textarea
        id={id}
        rows={oneLine ? 1 : 2}
        className={cn(
          oneLine
            ? 'min-h-8 max-h-[92px] resize-none py-[5px] pointer-coarse:min-h-11'
            : 'min-h-14',
          className,
        )}
        maxLength={field.maxLength}
        readOnly={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  return (
    <Input
      id={id}
      aria-label={line ? label : undefined}
      autoComplete='off'
      maxLength={field.maxLength}
      readOnly={disabled}
      autoFocus={autoFocus}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...(field.type === 'integer' || field.type === 'decimal'
        ? numberInputProps('decimal')
        : {})}
      className={cn(
        'pointer-coarse:h-11',
        disabled && 'bg-muted/60 text-muted-foreground',
        className,
      )}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
