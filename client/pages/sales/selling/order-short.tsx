/** The day and the warehouse a line of the short sales order may keep of its own (chủ dự án 2026-12-22). */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import type { CatalogRefs, DescribedField } from '#components/document-list';
import { DOC_INVALID_CLASS } from '#components/document-form';
import { cn } from '#lib/utils';

import { DocControl } from '../../accounting/payments/doc-control.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import { ORDER_KEY } from './config.js';

/** "Ngày giao riêng" and "Kho riêng" of a line: empty, faded words say it follows the head; a clear mark goes back to that. */
export function OrderOwnCell({
  docType = ORDER_KEY,
  name,
  row,
  id,
  field,
  headValue,
  refs,
  invalid,
  onChange,
}: {
  /** The delivery note reads "Kho riêng" the same way. */
  readonly docType?: string;
  readonly name: 'deliveryDate' | 'warehouse';
  readonly row: LineDraft;
  readonly id: string;
  readonly field: DescribedField;
  readonly headValue: string;
  readonly refs?: CatalogRefs;
  readonly invalid: boolean;
  readonly onChange: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const own = row.values[name] ?? '';
  const set = own === headValue ? '' : own;
  if (name === 'deliveryDate')
    return (
      <DatePicker
        id={id}
        label={t('shortForms.order.ownDay')}
        value={set}
        onChange={onChange}
        clearable={Boolean(set)}
        placeholder={t('shortForms.order.followDay')}
        className={cn('w-full min-w-0', invalid && DOC_INVALID_CLASS)}
      />
    );
  return (
    <DocControl
      docType={docType}
      field={field}
      line='items'
      id={id}
      label={t('shortForms.order.ownWarehouse')}
      value={set}
      onChange={onChange}
      head={row.values}
      refs={refs}
      invalid={invalid}
      clearable
      placeholder={t('shortForms.order.followWarehouse')}
      className='w-full min-w-0 text-left pointer-coarse:h-11'
    />
  );
}
