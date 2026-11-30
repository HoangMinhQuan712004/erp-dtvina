import { useTranslation } from '@nocobase/i18n/client';
import { Repeat } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import type { RecordMenuItem } from '#components/record-page/record-page';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { RepeatDialog } from './repeat-dialog.js';

/**
 * "Lặp định kỳ" in the "⋯" menu of an approved journal entry or payment entry (Frappe's "Repeat", `toolbar.js`
 * `add_auto_repeat`: shown for a saved document that has no auto repeat yet). It opens Frappe's own box (frequency, start
 * date, end date), which saves the auto repeat at once. A document that is already repeated shows "Xem lặp định kỳ" instead,
 * which opens that record (Frappe shows the read-only link field). The entry is left out for someone who may not add an auto
 * repeat. `dialog` is the box: the caller renders it beside the page, and `onCreated` reloads the record.
 */
export function useRepeatMenu(
  typeKey: 'journalEntry' | 'paymentEntry',
  onCreated: () => void,
): {
  readonly items: (
    record: Readonly<Record<string, unknown>>,
  ) => readonly RecordMenuItem[];
  readonly dialog: ReactElement | null;
} {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const canCreate = useDocumentCan('autoRepeat', 'create').can;
  const [asking, setAsking] = useState<string>();
  const items = (
    record: Readonly<Record<string, unknown>>,
  ): readonly RecordMenuItem[] => {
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
    if (!canCreate) return [];
    return [
      {
        key: 'repeat',
        label: t('accounting.recurring.repeatMenu.add'),
        icon: Repeat,
        separatorBefore: true,
        onSelect: () => setAsking(id),
      },
    ];
  };
  const dialog = asking ? (
    <RepeatDialog
      open
      typeKey={typeKey}
      documentId={asking}
      onClose={() => setAsking(undefined)}
      onCreated={() => {
        setAsking(undefined);
        onCreated();
      }}
    />
  ) : null;
  return { items, dialog };
}
