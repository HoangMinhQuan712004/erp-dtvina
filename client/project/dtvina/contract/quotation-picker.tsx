import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf } from '../../../pages/catalogs/form-model.js';

const OPEN = JSON.stringify([
  { field: 'status', op: 'in', value: ['approved', 'active', 'completed'] },
  { field: 'isLost', op: 'eq', value: false },
  { field: 'isSuperseded', op: 'eq', value: false },
]);
const PATH = `documents/quotation/records?filter=${encodeURIComponent(OPEN)}&limit=100&sort=-transactionDate`;

/** The newest hundred quotations a contract can be made from. */
export function QuotationPicker({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{
    data: { items: readonly Readonly<Record<string, unknown>>[] };
  }>(PATH, { scopes: ['documents/quotation'] });
  return (
    <ChoiceCombobox
      id={id}
      label={t('dtvContract.fields.quotation')}
      value={value}
      options={(read.data?.data.items ?? []).map((row) => ({
        value: textOf(row.id),
        label: textOf(row.number),
        note: [textOf(row.customerName), dayText(textOf(row.transactionDate))]
          .filter(Boolean)
          .join(', '),
      }))}
      placeholder={t('dtvContract.form.byHand')}
      clearable
      className='w-full min-w-0'
      onChange={onChange}
    />
  );
}
