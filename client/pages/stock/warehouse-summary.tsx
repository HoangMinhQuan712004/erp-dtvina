import { useTranslation } from '@nocobase/i18n/client';

import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import { useWarehousePanel } from './warehouse-panel.js';
import { Account, Figures, Place } from './warehouse-summary-blocks.js';
import { useFeatureOff } from '#lib/features';

/** The side column of a warehouse: the figures, the place and the account, each a group of its own (docs/design/kho-ui.md, mục 7). */
export function useWarehouseSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const id = bundle ? String(bundle.record.id) : '';
  const panel = useWarehousePanel(id).data?.data;
  if (!bundle || !panel) return [];
  return [
    {
      label: t('stockUi.item.groups.figures'),
      section: true,
      value: <Figures panel={panel} />,
    },
    {
      label: t('stockUi.item.groups.stock'),
      section: true,
      value: (
        <Place
          panel={panel}
          canEdit={
            bundle.permissions.update === true && bundle.record.active !== false
          }
        />
      ),
    },
    ...(noAccounting
      ? []
      : [
          {
            label: t('stockUi.item.groups.accounting'),
            section: true,
            value: <Account panel={panel} />,
          },
        ]),
  ];
}
