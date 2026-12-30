import { useTranslation } from '@nocobase/i18n/client';
import { SquarePen } from 'lucide-react';
import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ReactElement,
} from 'react';

import type { RecordPageBundle } from '#components/record-page/model';
import type { RecordStep } from '#components/record-page/record-page';
import { useFeatures } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { hasOutputLeft, type Row } from './model.js';

const sheet = lazy(() => import('./dialog.js'));

/**
 * "Ghi sản lượng" in the head of a work order (`client/pages/manufacturing/work-order/record-drawer.tsx`). The pages of job cards
 * are closed here and the core takes no finished good in before its operations are done, so this is how they are. Only where those
 * pages are closed: elsewhere the core's own buttons stay.
 */
export function useOutputStep(): {
  readonly offered: (record: Row) => boolean;
  readonly step: RecordStep;
  readonly dialogOf: (
    bundle: RecordPageBundle | undefined,
  ) => ReactElement | null;
} {
  const { t } = useTranslation();
  const closed = useFeatures().answer.disabled.includes('dtvPapers');
  const { can } = useDocumentCan('workOrder', 'update');
  const [open, setOpen] = useState(false);
  return {
    offered: (record) => closed && can && hasOutputLeft(record),
    step: {
      key: 'dtvOutput',
      label: t('dtvOutput.title'),
      icon: SquarePen,
      onSelect: () => setOpen(true),
    },
    dialogOf: (bundle) =>
      open && bundle
        ? createElement(
            Suspense,
            { fallback: null },
            createElement(sheet, { bundle, onClose: () => setOpen(false) }),
          )
        : null,
  };
}
