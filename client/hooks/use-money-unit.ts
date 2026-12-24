import { useTranslation } from '@nocobase/i18n/client';
import { useContext } from 'react';

import { DocCurrency } from './doc-currency-context.js';

/** The unit word of an amount: the document's currency when it has one, else the company's ("đ"). */
export function useMoneyUnit(): string {
  const { t } = useTranslation();
  const document = useContext(DocCurrency);
  // A document in the company's own currency reads "đ" as everything else does; only a foreign one is named by its code.
  return document && document !== 'VND'
    ? document
    : t('catalogs.common.currency');
}
