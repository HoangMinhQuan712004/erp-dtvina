import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { ShortTotals } from '#components/short-form';

import { useViewText } from '../../../pages/stock/view-parts.js';
import type { ContractFigures } from './model.js';

/** Goods, discount, other charges, VAT and the value of the contract. */
export function ContractTotals({
  figures,
}: {
  readonly figures: ContractFigures;
}): ReactElement {
  const { t } = useTranslation();
  const { money } = useViewText();
  const cell = (name: keyof ContractFigures) => ({
    key: name,
    label: t(`dtvContract.fields.${name}`),
    value: money(figures[name]),
  });
  return (
    <ShortTotals
      cells={[
        cell('goodsAmount'),
        figures.discountAmount !== 0 && cell('discountAmount'),
        figures.chargesAmount !== 0 && cell('chargesAmount'),
        cell('vatAmount'),
      ]}
      total={{
        key: 'total',
        label: t('dtvContract.fields.totalAmount'),
        value: `${money(figures.totalAmount)} ${t('stockScreens.currency')}`,
      }}
    />
  );
}
