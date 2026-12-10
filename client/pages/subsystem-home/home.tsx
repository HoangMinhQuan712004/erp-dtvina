import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';

import { useRouteAccess } from '../../routing/route-context.js';
import { QuickCreate } from '../catalogs/module-home.js';
import { ModuleEntries } from './entries.js';
import { moduleOf, useSubsystemMenu } from './menu.js';
import { ModuleProcess } from './parts.js';

/**
 * Application change (docs/design/quy-hoach-erp.md): the overview of Tài sản, the one subsystem without a route group
 * of its own: the create button, the process diagram and reports, then every page of the column. The other four
 * overviews are their module's home page.
 */
export function SubsystemHomePage(): ReactElement {
  const { t } = useTranslation();
  const { icon, tone, title } = moduleOf('fixedAssets');
  const { loading } = useRouteAccess();
  const item = useSubsystemMenu()('fixedAssets');
  return (
    <PageContainer>
      <PageHeader
        title={t(title)}
        description={t('moduleMap.descriptions.fixedAssets')}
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
        <div className='@container flex min-w-0 flex-col gap-6'>
          <QuickCreate types={['asset']} />
          <ModuleProcess module='fixedAssets' />
          <ModuleEntries module='fixedAssets' />
        </div>
      )}
    </PageContainer>
  );
}
