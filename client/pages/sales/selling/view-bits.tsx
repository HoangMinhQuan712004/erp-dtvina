/** What the views of an order and an invoice share: the debt under the customer card. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { ShortCredit, ShortLink } from '#components/short-form';

import { formatAmount } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { unbilledOf, type CreditStatus } from './credit-status.js';

/** "Khách đang nợ", with the meter and what is left when the customer has a limit. */
export function CustomerDebt({
  credit,
  adds = 0,
}: {
  readonly credit: CreditStatus;
  /** This paper's own share, while it waits for approval: the reader is about to add it (#316). */
  readonly adds?: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // The card writes plain numbers, as the mock does: the limit and what is left share one line.
  const money = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  if (numberOf(credit.limit) > 0)
    return (
      <ShortCredit
        label={t('shortForms.view.debt')}
        // What may still be owed counts the goods ordered or delivered and not yet invoiced, as every screen does.
        used={numberOf(credit.outstanding) + adds}
        adds={adds}
        owed={credit.owed}
        unbilled={unbilledOf(credit)}
        limit={credit.limit}
        money={money}
      />
    );
  const owed = numberOf(credit.owed);
  return (
    <ShortLink
      label={t(
        owed < 0 ? 'shortForms.frame.creditOver' : 'shortForms.view.debt',
      )}
    >
      {money(Math.abs(owed))}
    </ShortLink>
  );
}

/** "Đang nợ 88.825.000, còn được nợ 211.175.000": the card's second line on a phone, in place of the block. */
export function PartySub({
  wide,
  credit,
}: {
  readonly wide: ReactNode;
  readonly credit: CreditStatus | undefined;
}): ReactNode {
  const { t, i18n } = useTranslation();
  if (!credit) return wide;
  const money = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  const owed = numberOf(credit.owed);
  const limit = numberOf(credit.limit);
  return (
    <>
      <span data-view-wide>{wide}</span>
      <span data-view-narrow data-view-debt>
        {t(owed < 0 ? 'shortForms.view.paidAhead' : 'shortForms.view.owing', {
          amount: money(Math.abs(owed)),
        })}
        {limit > 0
          ? t('shortForms.view.mayOwe', {
              amount: money(Math.max(0, limit - numberOf(credit.outstanding))),
            })
          : null}
      </span>
    </>
  );
}
