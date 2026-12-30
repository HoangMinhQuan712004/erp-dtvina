import { useTranslation } from '@nocobase/i18n/client';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import type { DefectKind } from './model.js';

/** A kind of defect in words, and its quantity: days for one that is late, pieces for the others. */
export function useDefectWords(): {
  readonly kind: (kind: DefectKind) => string;
  readonly qty: (kind: DefectKind, qty: number) => string;
} {
  const { t, i18n } = useTranslation();
  return {
    kind: (kind) => t(`dtvInspection.kinds.${kind}`),
    qty: (kind, qty) => {
      const figure = formatAmount(String(qty), i18n.language);
      return kind === 'overdue'
        ? t('dtvInspection.days', { value: figure })
        : figure;
    },
  };
}
