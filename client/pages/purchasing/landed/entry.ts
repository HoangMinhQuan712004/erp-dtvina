import { Split } from 'lucide-react';
import { useTranslation } from '@nocobase/i18n/client';
import { useNavigate } from 'react-router';

import type { RecordMenuItem } from '#components/record-page/record-page';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import {
  LANDED_KEY,
  newLandedPath,
  type Entry,
  type ReceivingType,
} from './model.js';

/** The vouchers made on a receipt or an invoice, and whether "Phân bổ chi phí mua" is offered on it (`landedCosts/entry`). */
export function useLandedEntry(
  type: ReceivingType,
  id: string,
  active = true,
): Entry | undefined {
  const off = useFeatureOff('landedCosts');
  return useListData<{ data: Entry }>(
    `purchasing/landedCosts/entry?${new URLSearchParams({ type, id }).toString()}`,
    {
      active: active && !off && Boolean(id),
      scopes: [`documents/${LANDED_KEY}`, `documents/${type}`],
    },
  ).data?.data;
}

/** The "⋯" menu entry that opens a new voucher with this receipt or invoice filled in. */
export function useLandedMenuItems(
  type: ReceivingType,
  id: string,
  active = true,
): readonly RecordMenuItem[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const entry = useLandedEntry(type, id, active);
  if (!entry?.shown) return [];
  return [
    {
      key: 'landedCost',
      label: t('purchasingLanded.menu'),
      icon: Split,
      disabled: !entry.enabled,
      onSelect: () => void navigate(newLandedPath(type, id)),
    },
  ];
}
