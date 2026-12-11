import { useTranslation } from '@nocobase/i18n/client';
import { HomeIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Navigate } from 'react-router';

import { useCommandPalette } from '#components/command-palette';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { openState } from '#lib/subsystem';

import { railTarget } from '../../layouts/module-navigation.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { buildRouteNavigation } from '../../routing/route-navigation.js';
import { HomeDashboard } from './dashboard.js';
import { SetupForm } from './setup-form.js';
import { SetupGuide } from './setup-guide.js';
import { useSetup, type SetupGuideItems } from './use-setup.js';

/**
 * The landing page. Application change (docs/design/visual-language.md, bước 3; storage/ui-workflow/visual-redo-a1/
 * design.md): a page header in the Home tone with today's date, then, inside the signed-in shell, a strip of figures
 * (unread, to do, and the people and units an administrator may see) and the pages and documents opened recently.
 *
 * Application change (2026-11-22, owner request): the template's introduction to building with a coding agent ("Bạn
 * mô tả, Agent xây dựng") and the featured capabilities from the Foundation guide ("Những gì ứng dụng đã có sẵn") are
 * removed; both speak to whoever builds the application, not to the people using it. The capability guide itself is
 * still reached from System settings.
 *
 * Application change (docs/design/quy-hoach-erp.md, L8): a person who may open one subsystem only goes straight to its
 * overview, after signing in as much as on any later visit to `/`.
 *
 * Application change (2026-12-11, .agents/rules/accounting.md, "Thiết lập ban đầu"): for whoever may change the accounting
 * settings, a new installation shows the declaration form here, then the "Bắt đầu sử dụng" list in place of the figures.
 */
export default function HomeRoute(): ReactElement {
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const only = useMemo(() => {
    if (loading) return undefined;
    const subsystems = buildRouteNavigation(routes, denied).filter(
      (item) => item.subsystem,
    );
    if (subsystems.length !== 1) return undefined;
    const target = railTarget(subsystems[0]);
    return target && { to: target.path, from: subsystems[0].subsystem! };
  }, [routes, denied, loading]);
  // Until the permissions answer, nobody knows whether this page is the one to show.
  if (loading) return <Loading />;
  if (only)
    return <Navigate replace to={only.to} state={openState(only.from)} />;
  return <HomePage />;
}

function HomePage(): ReactElement {
  const palette = useCommandPalette();
  // The figures, the recent lists and the first setup belong to the signed-in shell; outside it they are left out.
  return palette ? <ShellHome palette={palette} /> : <HomeFrame />;
}

function ShellHome({
  palette,
}: {
  readonly palette: NonNullable<ReturnType<typeof useCommandPalette>>;
}): ReactElement {
  const setup = useSetup();
  const { status } = setup;
  if (status && !status.declared)
    return (
      <PageContainer className='mx-auto max-w-6xl'>
        <SetupForm status={status} onDone={setup.take} />
      </PageContainer>
    );
  const items =
    status?.guide && !status.guide.hidden && !allDone(status.guide.items)
      ? status.guide.items
      : null;
  return (
    <HomeFrame>
      {setup.waiting ? (
        <Loading />
      ) : (
        <HomeDashboard
          pages={palette.pages}
          recent={palette.recent}
          lead={
            status && items ? (
              <SetupGuide status={status} items={items} onChange={setup.take} />
            ) : undefined
          }
        />
      )}
    </HomeFrame>
  );
}

const allDone = (items: SetupGuideItems | null): boolean =>
  !items || Object.values(items).every(Boolean);

function HomeFrame({
  children,
}: {
  readonly children?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // The day the page was opened; a page left open overnight shows it until the next visit.
  const [now] = useState(() => new Date());
  const today = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'full',
  }).format(now);

  return (
    <PageContainer className='mx-auto max-w-6xl space-y-10'>
      <PageHeader
        icon={HomeIcon}
        tone='green'
        title={t('navigation.home')}
        description={today}
      />
      {children}
    </PageContainer>
  );
}
