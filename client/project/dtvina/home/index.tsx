import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';

import { CompanySetup } from '../../../pages/company-type/setup/index.js';
import { dayPart, givenName } from '../../../pages/home/model.js';
import { SetupGuide, SetupStrip } from '../../../pages/home/setup-guide.js';
import { needsSetup, useSetup } from '../../../pages/home/use-setup.js';
import { useRouteAccess } from '../../../routing/route-context.js';
import { Shortcuts } from './shortcuts.js';
import { useShortcuts } from './use-shortcuts.js';
import { useWork } from './use-work.js';
import { WorkList } from './work-list.js';

/**
 * The first page at DT Vina, in the place of the core's "Nhà máy hôm nay" (`../routes.ts`): what a person does most, then the
 * core's own list of what waits. No drawing and no figure that is not a count of papers. The core's first setup keeps its place
 * for whoever has steps of it left: open over the list, or one line when put off.
 *
 * Everybody lands here. The core sends a person with one module to its overview; their shortcuts are on this page.
 */
export default function DtvHome(): ReactElement {
  const { loading } = useRouteAccess();
  const setup = useSetup();
  if (loading || setup.waiting) return <Loading />;
  return setup.status && needsSetup(setup.status) ? (
    <CompanySetup status={setup.status} onDone={setup.take} />
  ) : (
    <Page setup={setup} />
  );
}

function Page({
  setup: { status, take, reload },
}: {
  readonly setup: ReturnType<typeof useSetup>;
}): ReactElement {
  const { t } = useTranslation();
  const shortcuts = useShortcuts();
  const work = useWork();
  const guide = status?.guide;
  const steps = guide?.state === 'finished' ? null : guide?.steps;
  const props =
    status && guide && steps ? { status, guide, steps, onChange: take } : null;
  const nowhere =
    !shortcuts.pending && !shortcuts.items.length && !work.tabs.length;
  return (
    <PageContainer className='laptop-zoom space-y-5' data-slot='dtv-home'>
      <Greeting />
      <Shortcuts {...shortcuts} />
      {props ? (
        guide?.state === 'open' ? (
          <SetupGuide {...props} onAdded={reload} />
        ) : (
          <SetupStrip {...props} />
        )
      ) : null}
      {work.tabs.length ? <WorkList work={work} /> : null}
      {nowhere ? (
        <div className='rounded-xl border bg-card px-4 py-8 text-center'>
          <h2 className='font-semibold'>{t('homeFactory.noAccess')}</h2>
          <p className='text-sm text-muted-foreground'>
            {t('homeFactory.noAccessHint')}
          </p>
        </div>
      ) : null}
    </PageContainer>
  );
}

function Greeting(): ReactElement {
  const { t, i18n } = useTranslation();
  const { session } = useAuthentication();
  // The day the page was opened; a page left open overnight shows it until the next visit.
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [now] = useState(() => new Date());
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full' }).format(now),
    [i18n.language, now],
  );
  const name = givenName(session?.user.name ?? '');
  return (
    <header>
      <p className='text-sm text-muted-foreground'>{today}</p>
      <h1 className='font-heading text-28 font-semibold tracking-tight'>
        {name
          ? t(`homeDashboard.hero.${dayPart(now.getHours())}`, { name })
          : t('homeDashboard.hero.plain')}
      </h1>
    </header>
  );
}
