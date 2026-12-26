import { useMemo, type ReactElement } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { LockIcon } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { SHELL_PAGE_TONES } from '#lib/module-tone';
import { Button } from '#components/ui/button';
import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

/**
 * `/records/:type/:id`, the address a notice carries (a comment's @mention): forwards to the type's record page with
 * the same query, such as `?comment=<id>`, or says so to who may not open it: never the search page, whose rows would
 * not open either (#305). It replaces itself in history, so Back returns to where the person came from.
 */
export default function RecordForwardPage(): ReactElement {
  const { type = '', id } = useParams();
  const location = useLocation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  const { t } = useTranslation();
  if (loading) return <Loading />;
  // No id: a notice about many records leads to the type's list.
  const target =
    id === undefined ? links.listPath(type) : links.recordPath(type, id);
  if (!target)
    return (
      <PageContainer>
        <EmptyState
          icon={LockIcon}
          tone={SHELL_PAGE_TONES.search}
          title={t('recordPage.closed.title')}
          description={t('recordPage.closed.hint')}
          action={
            <Button nativeButton={false} render={<Link to='/inbox' />}>
              {t('recordPage.closed.back')}
            </Button>
          }
        />
      </PageContainer>
    );
  return (
    <Navigate
      replace
      // The opener's origin (`#lib/return-origin`) must survive the forward.
      state={location.state as unknown}
      to={`${target}${location.search}`}
    />
  );
}
