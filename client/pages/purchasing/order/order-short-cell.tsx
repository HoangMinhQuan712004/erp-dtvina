import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import type { CatalogRefs, DescribedField } from '#components/document-list';
import { DOC_INVALID_CLASS } from '#components/document-form';
import { shortTaxName } from '#components/short-form/tax-names';
import { cn } from '#lib/utils';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import { ORDER_KEY } from '../config.js';

/** One added cell of a line. */
export function ShortLineCell({
  name,
  row,
  id,
  field,
  head,
  headDay,
  refs,
  invalid,
  onChange,
  rateText,
}: {
  readonly name: string;
  readonly row: LineDraft;
  readonly id: string;
  readonly field: DescribedField;
  readonly head: {
    readonly scheduleDate: string;
    readonly setWarehouse: string;
  };
  readonly headDay: string;
  readonly refs?: CatalogRefs;
  readonly invalid: boolean;
  readonly onChange: (next: string) => void;
  /** What this line is taxed at while it names no level of its own. */
  readonly rateText?: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = t(field.title);
  const own = row.values[name] ?? '';
  if (name === 'discountPercentage')
    return (
      <NumberCell
        id={id}
        value={own}
        onChange={onChange}
        unit='percent'
        label={label}
        invalid={invalid}
        className='w-full min-w-0 pointer-coarse:h-11'
      />
    );
  if (name === 'scheduleDate') {
    // The head's day is what an empty line takes, so it is what an empty line shows, faded.
    const set = own && own !== head.scheduleDate ? own : '';
    return (
      <DatePicker
        id={id}
        label={label}
        value={set}
        onChange={onChange}
        clearable={Boolean(set)}
        placeholder={headDay || undefined}
        className={cn('w-full min-w-0', invalid && DOC_INVALID_CLASS)}
      />
    );
  }
  const inherits = name === 'warehouse';
  return (
    <DocControl
      docType={ORDER_KEY}
      field={field}
      line='items'
      id={id}
      label={label}
      value={inherits && own === head.setWarehouse ? '' : own}
      onChange={onChange}
      head={row.values}
      refs={refs}
      {...(name === 'itemTaxTemplate' ? { nameAs: shortTaxName } : {})}
      invalid={invalid}
      clearable
      oneLine={name === 'description'}
      placeholder={
        inherits
          ? t('muaForm.followWarehouse')
          : name === 'itemTaxTemplate'
            ? rateText || t('shortForms.frame.taxPick')
            : undefined
      }
      className='w-full min-w-0 text-left pointer-coarse:h-11'
    />
  );
}
