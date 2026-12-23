/** What the views of an order and an invoice share: the debt under the customer card. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ShortCredit, ShortLink } from '#components/short-form';

import { formatAmount } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import type { CreditStatus } from './credit-status.js';

/** "Khách đang nợ", with the meter and what is left when the customer has a limit. */
export function CustomerDebt({
  credit,
}: {
  readonly credit: CreditStatus;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // The card writes plain numbers, as the mock does: the limit and what is left share one line.
  const money = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  if (numberOf(credit.limit) > 0)
    return (
      <ShortCredit
        label={t('shortForms.view.debt')}
        used={credit.owed}
        limit={credit.limit}
        money={money}
      />
    );
  const owed = numberOf(credit.owed);
  return (
    <ShortLink
      label={t(owed < 0 ? 'shortForms.frame.creditOver' : 'shortForms.view.debt')}
    >
      {money(Math.abs(owed))}
    </ShortLink>
  );
}
