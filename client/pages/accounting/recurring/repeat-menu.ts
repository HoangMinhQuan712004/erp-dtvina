import { useTranslation } from '@nocobase/i18n/client';
import { Repeat } from 'lucide-react';
import { useNavigate } from 'react-router';

import type { RecordMenuItem } from '#components/record-page/record-page';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';

/**
 * "Lặp định kỳ" in the "⋯" menu of an approved journal entry or payment entry (Frappe's "Repeat", `toolbar.js`
 * `add_auto_repeat`: shown for a saved document that has no auto repeat yet). It opens the auto repeat's add form with the
 * source already chosen. A document that is already repeated shows "Xem lặp định kỳ" instead, which opens that record
 * (Frappe shows the read-only link field). The entry is left out for someone who may not add an auto repeat, and while the
 * auto repeat page is one they may not open.
 */
export function useRepeatMenu(
  typeKey: 'journalEntry' | 'paymentEntry',
): (record: Readonly<Record<string, unknown>>) => readonly RecordMenuItem[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const canCreate = useDocumentCan('autoRepeat', 'create').can;
  return (record) => {
    if (record.status !== 'approved') return [];
    const id = String(record.id);
    const repeat =
      typeof record.autoRepeat === 'string' ? record.autoRepeat : '';
    if (repeat) {
      const to = links.recordPath('autoRepeat', repeat);
      return to
        ? [
            {
              key: 'viewRepeat',
              label: t('accounting.recurring.repeatMenu.view'),
              icon: Repeat,
              separatorBefore: true,
              onSelect: () => void navigate({ pathname: to, search }),
            },
          ]
        : [];
    }
    const create = links.creates.find((entry) => entry.type === 'autoRepeat');
    if (!canCreate || !create) return [];
    return [
      {
        key: 'repeat',
        label: t('accounting.recurring.repeatMenu.add'),
        icon: Repeat,
        separatorBefore: true,
        onSelect: () =>
          void navigate({
            pathname: create.path,
            search: `?${new URLSearchParams({ referenceDoctype: typeKey, referenceDocument: id })}`,
          }),
      },
    ];
  };
}
