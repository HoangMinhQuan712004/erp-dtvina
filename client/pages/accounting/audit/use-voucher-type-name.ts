import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import { VOUCHER_TYPE_NAMES } from './audit-model.js';

/** The name of a voucher type; a type with no name in the words is "chứng từ khác", never its key. */
export function useVoucherTypeName(): (type: string) => string {
  const { t } = useTranslation();
  return useCallback(
    (type: string) =>
      VOUCHER_TYPE_NAMES.includes(type)
        ? t(`auditBooks.types.${type}`)
        : t('auditBooks.types.other'),
    [t],
  );
}
