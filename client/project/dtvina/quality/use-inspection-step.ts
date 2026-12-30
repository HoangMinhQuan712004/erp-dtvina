import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardCheck } from 'lucide-react';
import { createElement, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import type { RecordStep } from '#components/record-page/record-page';
import { useFeatures } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { INSPECTION, newInspectionHref, useInspectedOrder } from './model.js';
import { LatestInspection } from './result.js';

/**
 * "Kiểm chất lượng" in the head of a work order, and the result of the inspection that decides beside its state
 * (`client/pages/manufacturing/work-order/record-drawer.tsx`). Only in this edition: elsewhere nothing is asked and nothing drawn.
 */
export function useInspectionStep(orderId: string): {
  /** None for who may not write an inspection, or on an order that is not in production. */
  readonly steps: readonly RecordStep[];
  readonly badge: ReactElement | null;
} {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { disabled } = useFeatures().answer;
  const ours =
    disabled.includes('dtvPapers') && !disabled.includes('dtvQuality');
  const { can } = useDocumentCan(ours ? INSPECTION : '', 'create');
  const { order } = useInspectedOrder(orderId, ours);
  return {
    steps:
      ours && can && order?.open
        ? [
            {
              key: 'dtvInspection',
              label: t('dtvInspection.make'),
              icon: ClipboardCheck,
              onSelect: () =>
                void navigate(
                  newInspectionHref(
                    orderId,
                    order.holding.length ? order.latest?.operationId : null,
                  ),
                ),
            },
          ]
        : [],
    badge: order?.latest
      ? createElement(LatestInspection, { latest: order.latest })
      : null,
  };
}
