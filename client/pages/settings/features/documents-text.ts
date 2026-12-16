import { useTranslation } from '@nocobase/i18n/client';

import type { FeatureItem } from './model.js';

/** "3.412 chứng từ", as the card and the questions say it. */
export function useDocumentsText(): (item: FeatureItem | undefined) => string {
  const { t, i18n } = useTranslation();
  return (item) =>
    t('features.page.documents', {
      count: item?.documents?.count ?? 0,
      formatted: new Intl.NumberFormat(i18n.language).format(
        item?.documents?.count ?? 0,
      ),
    });
}
