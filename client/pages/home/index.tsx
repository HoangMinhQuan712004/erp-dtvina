import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { cn } from 'cn';

import { useCommandPalette } from '#components/command-palette';
import { Loading } from '#components/loading';
import { useMediaQuery } from '#components/list-detail/layout';
import { PageContainer } from '#components/page-container';
import { openState } from '#lib/subsystem';

import { railTarget } from '../../layouts/module-navigation.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { buildRouteNavigation } from '../../routing/route-navigation.js';
import { HeroArt } from './art.js';
import { HomeDashboard } from './dashboard.js';
import { SetupForm } from './setup-form.js';
import { SetupGuide, SetupStrip } from './setup-guide.js';
import { useSetup } from './use-setup.js';
import { useFeatureOff } from '#lib/features';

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
  if (setup.status && !setup.status.declared)
    return (
      <PageContainer className='mx-auto max-w-6xl'>
        <FirstSetup status={setup.status} onDone={setup.take} />
      </PageContainer>
    );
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
  const setup = useSetup();
  const { status } = setup;
  if (status && !status.declared)
    return (
      <PageContainer className='mx-auto max-w-6xl'>
        <FirstSetup status={status} onDone={setup.take} />
      </PageContainer>
    );
  const guide = status?.guide;
  const steps = guide && guide.state !== 'finished' ? guide.steps : null;
  const open = Boolean(steps) && guide?.state === 'open';
  const setupProps =
    status && guide && steps
      ? { status, guide, steps, onChange: setup.take }
      : null;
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

/**
 * The declaration of the company, step 1 of 7: the form on the left, and on the right (from 768px, with the picture) what
 * the other six steps are, which can be done in any order or later.
 */
function FirstSetup({
  status,
  onDone,
}: {
  readonly status: NonNullable<ReturnType<typeof useSetup>['status']>;
  readonly onDone: (next: typeof status) => void;
}): ReactElement {
  const { t } = useTranslation();
  const wide = useMediaQuery('(min-width: 768px)');
  // Kế toán off: nothing follows the declaration, so no list of steps and the form stands alone.
  const noAccounting = useFeatureOff('accounting');
  const rest = (status.guide?.steps ?? []).map((step) => step.key);
  const names = rest.length
    ? rest
    : ([
        'bank',
        'customers',
        'suppliers',
        'stock',
        'opening',
        'users',
      ] as const);
  return (
    <div
      className={cn(
        'grid overflow-hidden rounded-xl border bg-card',
        noAccounting ? 'mx-auto w-full max-w-xl' : 'md:grid-cols-[1.08fr_1fr]',
      )}
    >
      <SetupForm status={status} onDone={onDone} framed={false} />
      {wide && !noAccounting ? (
        <aside
          data-slot='home-setup-aside'
          className='relative flex flex-col gap-3 border-l bg-muted/60 px-8 py-6'
        >
          <div className='relative h-60 text-primary'>
            <HeroArt
              name='finance'
              className='inset-0 right-0 w-full lg:w-full'
            />
          </div>
          <h2 className='font-heading text-16 font-semibold'>
            {t('homeSetup.first.after', { count: names.length })}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('homeSetup.first.any')}
          </p>
          <ol className='grid grid-cols-2 gap-x-6 gap-y-2 text-sm'>
            {(['company', ...names] as const).map((name, index) => (
              <li
                key={name}
                aria-current={index === 0 ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2',
                  index === 0 && 'font-semibold',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full border text-[0.6875rem] font-semibold tabular-nums',
                    index === 0 &&
                      'border-primary bg-primary text-primary-foreground',
                  )}
                >
                  {index + 1}
                </span>
                {t(`homeSetup.steps.${name}.title`)}
              </li>
            ))}
          </ol>
        </aside>
      ) : null}
    </div>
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
    <PageContainer className='space-y-5'>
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
