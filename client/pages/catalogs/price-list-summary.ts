import { useTranslation } from '@nocobase/i18n/client';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

/** "Số dòng giá" of a price list (docs/design/catalogs.md, "Ngăn bản ghi"). */
export function usePriceListSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  if (!bundle) return [];
  const lines = (bundle.record.lines as { items?: unknown[] } | undefined)
    ?.items;
  return [
    {
      label: t('catalogs.summary.lineCount'),
      value: (lines?.length ?? 0).toLocaleString(i18n.language),
    },
  ];
}
