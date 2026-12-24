import type { ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import { StockSettingsPage } from '../../stock/settings.js';
import { ShortSettingsPage } from './short.js';

/**
 * Thiết lập kho (K2u-b, docs/design/kho-ui.md, mục 8): Stock Settings and the company's stock columns on one form. The route, its name and its
 * grant are the ones of the Stock Settings page it replaces; the rows it had (default group and unit; item naming moved to the numbering page on 2026-12-18) are in the group "Mặt hàng".
 */
export default function GeneralStockSettings(): ReactElement {
  return useFeatureOff('fullEntry') ? (
    <ShortSettingsPage group='stock' />
  ) : (
    <StockSettingsPage />
  );
}
