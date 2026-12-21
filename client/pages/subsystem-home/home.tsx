import { useFeatureOff } from '#lib/features';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftRight,
  Building2,
  CalendarClock,
  CircleDollarSign,
  Layers,
  Wrench,
} from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';

import { useRouteAccess } from '../../routing/route-context.js';
import { useCatalogLinks } from '../catalogs/links.js';
import { moduleOf, useSubsystemMenu } from './menu.js';
import { Overview } from './overview.js';
import { RecentDocuments } from './recent-documents.js';

/** The documents of the assets whose changes "Mới cập nhật" lists. */
const ICONS = {
  asset: Building2,
  assetMovement: ArrowLeftRight,
  assetValueAdjustment: CircleDollarSign,
  assetRepair: Wrench,
  assetCapitalization: Layers,
  assetShiftAllocation: CalendarClock,
  assetMaintenanceLog: Wrench,
};

/**
 * Application change (docs/design/quy-hoach-erp.md): the overview of Tài sản, the one subsystem without a route group
 * of its own: the flow of an asset and the documents changed last; the pages themselves are in the column. The other four
 * overviews are their module's home page.
 */
export function SubsystemHomePage(): ReactElement {
  const { t } = useTranslation();
  const { icon, tone, title } = moduleOf('fixedAssets');
  // Kế toán off: no word of depreciation (docs/design/tai-san-khong-ke-toan.md, 4.9).
  const booksOff = useFeatureOff('accounting');
  // And none of upkeep when that switch is off as well.
  const careOff = useFeatureOff('assetMaintenance');
  const { loading } = useRouteAccess();
  const item = useSubsystemMenu()('fixedAssets');
  const links = useCatalogLinks('accounting');
  const types = Object.keys(ICONS).filter((type) => links.listPath(type));
  return (
    <PageContainer>
      <PageHeader
        title={t(title)}
        description={t(
          booksOff
            ? careOff
              ? 'assetsOwn.homeTextNoCare'
              : 'assetsOwn.homeText'
            : 'moduleMap.descriptions.fixedAssets',
        )}
        icon={icon}
        tone={tone}
      />
      {!item && !loading ? (
        <EmptyState
          icon={icon}
          tone={tone}
          title={t('catalogs.home.noAccess', { module: t(title) })}
          description={t('catalogs.home.noAccessText')}
        />
      ) : (
        <Overview
          module='fixedAssets'
          recent={
            types.length ? (
              <RecentDocuments types={types} tone={tone} icons={ICONS} />
            ) : null
          }
        />
      )}
    </PageContainer>
  );
}
