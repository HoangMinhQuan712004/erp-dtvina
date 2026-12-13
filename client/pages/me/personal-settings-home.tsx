import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';
import { Navigate } from 'react-router';

import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { Empty, EmptyHeader, EmptyTitle } from '#components/ui/empty';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { usePersonalWork, type WorkPage } from './use-personal-work.js';
import { isWorkRoute } from './work-flags.js';
import {
  buildPersonalSettingsNavigation,
  firstNavigationPage,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';

const WORK_ORDER: readonly WorkPage[] = [
  'security',
  'devices',
  'apiKeys',
  'notifications',
];

/**
 * `/me` itself is not a page (ca-nhan-v4): it opens the first page that has something to do, in the order Kiểm tra bảo
 * mật, Thiết bị, API key, Thông báo, and Hồ sơ when none has. A page the viewer may not open is skipped, and the first
 * page of the menu is the answer when Hồ sơ is not available either.
 */
export default function PersonalSettingsHomePage(): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const items = useMemo(
    () => buildPersonalSettingsNavigation(routes, denied),
    [routes, denied],
  );
  const target = useMemo(() => firstNavigationPage(items), [items]);
  const work = usePersonalWork();
  if (loading || work === undefined) return <Loading />;
  const pages = new Map<string, string>();
  const collect = (list: readonly RouteNavigationItem[]): void => {
    for (const item of list) {
      if (item.route.componentLoader)
        pages.set(item.route.name, item.route.path);
      collect(item.children);
    }
  };
  collect(items);
  const picked = WORK_ORDER.filter((page) => work.includes(page))
    .map((page) => {
      for (const [name, path] of pages)
        if (isWorkRoute(name, page)) return path;
      return undefined;
    })
    .find((path) => path !== undefined);
  const profile = pages.get('personalProfile');
  if (picked) return <Navigate replace to={picked} />;
  if (profile) return <Navigate replace to={profile} />;
  if (target) return <Navigate replace to={target.path} />;
  return (
    <PageContainer>
      <Empty className='border border-dashed'>
        <EmptyHeader>
          <EmptyTitle>{t('settings.personal.empty')}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    </PageContainer>
  );
}
