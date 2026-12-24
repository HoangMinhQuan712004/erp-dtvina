import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Navigate } from 'react-router';

import { useCommandPalette } from '#components/command-palette';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { openState } from '#lib/subsystem';

import { railTarget } from '../../layouts/module-navigation.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { buildRouteNavigation } from '../../routing/route-navigation.js';
import { HomeDashboard } from './dashboard.js';
import { FactoryHome } from './factory/index.js';
import { useFeatureOff, useFeatures } from '#lib/features';
import { BlockError } from './block.js';
import { useFailedAt } from './hooks.js';
import { CompanySetup } from '../company-type/setup/index.js';
import { SetupGuide, SetupStrip } from './setup-guide.js';
import { needsSetup, useSetup } from './use-setup.js';

/**
 * The landing page: "Trang chủ" and today's date on one line, then, inside the signed-in shell, the everyday part
 * (`dashboard.tsx`).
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
 * settings, a new installation shows the declaration form here, then the "Thiết lập ban đầu" block: open, it takes the
 * place of the everyday part; put off, it is one strip above it; finished, it is gone.
 *
 * Application change (docs/design/loai-cong-ty-plan.md, đợt 7 and 8): the declaration form is the three-step setup of
 * `client/pages/company-type/setup/`, which covers the shell. It shows while nothing is declared and while a setup that stopped
 * half way waits for "Nạp tiếp".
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
    return (
      <OnlyModule>
        <Navigate replace to={only.to} state={openState(only.from)} />
      </OnlyModule>
    );
  return <HomePage />;
}

/**
 * One subsystem to open (a role's, or a project with the others switched off): straight there, except for whoever still
 * has to declare the company, who would otherwise never be asked. Nobody else waits for that answer.
 */
function OnlyModule({ children }: { readonly children: ReactNode }): ReactNode {
  // The first setup belongs to the signed-in shell, as on the home page itself.
  return useCommandPalette() ? (
    <DeclareFirst>{children}</DeclareFirst>
  ) : (
    children
  );
}

function DeclareFirst({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const setup = useSetup();
  if (setup.waiting) return <Loading />;
  if (setup.status && needsSetup(setup.status))
    return <CompanySetup status={setup.status} onDone={setup.take} />;
  return children;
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
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const features = useFeatures();
  const setup = useSetup();
  const { status } = setup;
  const failedAt = useFailedAt(features.status === 'failed');
  if (status && needsSetup(status))
    return <CompanySetup status={status} onDone={setup.take} />;
  // Which home this is depends on what is switched off: with no answer neither is drawn.
  if (features.status === 'pending') return <Loading />;
  if (features.status === 'failed')
    return (
      <HomeFrame>
        <BlockError
          title={t('homeDashboard.featuresFailed')}
          at={failedAt}
          onRetry={() => void features.reload()}
        />
      </HomeFrame>
    );
  const guide = status?.guide;
  const steps = guide && guide.state !== 'finished' ? guide.steps : null;
  const open = Boolean(steps) && guide?.state === 'open';
  const setupProps =
    status && guide && steps
      ? { status, guide, steps, onChange: setup.take }
      : null;
  // Application change (.agents/rules/shell.md, "Trang chủ"): with the books switched off the everyday part is the factory.
  // The open first setup keeps its own page; a folded one is the strip over the factory.
  if (noAccounting && !open && !setup.waiting)
    return (
      <FactoryHome
        lead={setupProps ? <SetupStrip {...setupProps} /> : undefined}
      />
    );
  return (
    <HomeFrame plain>
      {setup.waiting ? (
        <Loading />
      ) : (
        <HomeDashboard
          pages={palette.pages}
          recent={palette.recent}
          lead={
            setupProps ? (
              open ? (
                <SetupGuide {...setupProps} onAdded={setup.reload} />
              ) : (
                <SetupStrip {...setupProps} />
              )
            ) : undefined
          }
          leadOnly={open}
          setupNote={
            open && status && steps
              ? t('homeSetup.guide.heroNote', {
                  company: status.company.name,
                  count: steps.filter((s) => !s.done && !s.skipped).length,
                })
              : undefined
          }
        />
      )}
    </HomeFrame>
  );
}

function HomeFrame({
  children,
  plain = false,
}: {
  readonly children?: ReactNode;
  /** The greeting strip of the page draws the day and the title itself. */
  readonly plain?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // The day the page was opened; a page left open overnight shows it until the next visit.
  const [now] = useState(() => new Date());
  const today = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'full',
  }).format(now);

  return (
    <PageContainer className='laptop-zoom space-y-5'>
      {plain ? null : (
        <header className='flex flex-wrap items-baseline gap-x-3 gap-y-0.5'>
          <h1 className='font-heading text-xl font-semibold tracking-tight'>
            {t('navigation.home')}
          </h1>
          <p className='text-sm text-muted-foreground'>{today}</p>
        </header>
      )}
      {children}
    </PageContainer>
  );
}
