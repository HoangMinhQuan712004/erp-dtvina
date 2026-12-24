import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';

import { ChoiceField } from '../../catalogs/inputs.js';

interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly currency: string;
}

/**
 * Where the money of a customer goes (or comes from, for a refund) with Kế toán off: cash or one of the company's bank
 * accounts, by name. The server turns the choice into the ledger accounts (`paymentSource`, server/accounting/payment-rules.ts);
 * nobody picks an account here (docs/design/ban-hang-tron-ven.md, "Đã hẹn với chủ").
 */
export function PaymentSourceControl({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const sources =
    useListData<{ data: readonly PaySource[] }>('sales/paymentSources', {
      remember: true,
    }).data?.data ?? [];
  return (
    <ChoiceField
      search
      id={id}
      label={label}
      value={value}
      options={sources.map((source) => ({
        value: source.id,
        label:
          source.id === 'cash'
            ? t('sales.payment.cash')
            : [source.name, source.accountNo].filter(Boolean).join(' '),
      }))}
      onChange={onChange}
      disabled={disabled}
      compact
      className='w-full min-w-0'
    />
  );
}
