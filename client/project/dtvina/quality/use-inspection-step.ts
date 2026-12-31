import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardCheck } from 'lucide-react';
import { useNavigate } from 'react-router';

import type { RecordStep } from '#components/record-page/record-page';
import { useFeatures } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { INSPECTION, newInspectionHref, useInspectedOrder } from './model.js';

/**
 * "Kiểm chất lượng" of a work order, on its road (`../plan/road.tsx`), which says what the last inspection found. Only in this
 * edition: elsewhere nothing is asked. None for who may not write an inspection, or on an order that is not in production.
 */
export function useInspectionStep(orderId: string): RecordStep | undefined {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { disabled } = useFeatures().answer;
  const ours =
    disabled.includes('dtvPapers') && !disabled.includes('dtvQuality');
  const { can } = useDocumentCan(ours ? INSPECTION : '', 'create');
  const { order } = useInspectedOrder(orderId, ours);
  if (!ours || !can || !order?.open) return undefined;
  const again = order.holding.length > 0;
  return {
    key: 'dtvInspection',
    label: t(again ? 'dtvInspection.again' : 'dtvInspection.make'),
    icon: ClipboardCheck,
    onSelect: () =>
      void navigate(
        newInspectionHref(orderId, again ? order.latest?.operationId : null),
      ),
  };
}
