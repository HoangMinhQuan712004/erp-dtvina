import { useTranslation } from '@nocobase/i18n/client';
import { useContext } from 'react';

import { DocCurrency } from './doc-currency-context.js';

/** The unit word of an amount: the document's currency when it has one, else the company's ("VND"). */
export function useMoneyUnit(): string {
  const { t } = useTranslation();
  return useContext(DocCurrency) ?? t('catalogs.common.currency');
}
