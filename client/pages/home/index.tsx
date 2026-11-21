import { useTranslation } from '@nocobase/i18n/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { CAPABILITY_GUIDE_ACCESS } from '@nocobase/app-plugin-foundation/client';
import {
  ArrowRightIcon,
  SparklesIcon,
  ShieldCheckIcon,
  PaperclipIcon,
  GitBranchIcon,
  BellIcon,
  CalendarClockIcon,
  BotIcon,
  HomeIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import {
  CAPABILITY_GUIDE_PATH,
  capabilityPath,
  createCapabilityCatalog,
  entryContent,
  format,
  guideContent,
  type CatalogEntry,
  type GuideContent,
} from '@nocobase/app-plugin-foundation/capability-guide';

import applicationManifest from '../../../package.json' with { type: 'json' };

import { useCommandPalette } from '#components/command-palette';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { toneOf, type Tone } from '#components/tone';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#components/ui/card';

import { HomeDashboard } from './dashboard.js';

// The cards and their wording come from the capability guide, built from this application's own dependencies, so
// the home page and the guide never disagree; only the icons and tones are the page's own.
const catalog = createCapabilityCatalog(applicationManifest);
const HOME_ICONS: Readonly<Record<string, LucideIcon>> = {
  'app-plugin-authorization': ShieldCheckIcon,
  'app-plugin-file': PaperclipIcon,
  lifecycle: GitBranchIcon,
  'app-plugin-notification': BellIcon,
  'app-plugin-scheduler': CalendarClockIcon,
  'app-plugin-agents': BotIcon,
};
/**
 * Each featured capability's identity tone (visual-language.md): permissions violet as the Permissions module,
 * notifications rose as the inbox; the rest chosen so that neighbouring cards differ. Unlisted entries hash their id.
 */
const HOME_TONES: Readonly<Record<string, Tone>> = {
  'app-plugin-authorization': 'violet',
  'app-plugin-file': 'orange',
  lifecycle: 'lime',
  'app-plugin-notification': 'rose',
  'app-plugin-scheduler': 'amber',
  'app-plugin-agents': 'magenta',
};

/**
 * The landing page. Application change (docs/design/visual-language.md, bước 3; storage/ui-workflow/visual-redo-a1/
 * design.md): a page header in the Home tone with today's date, then, inside the signed-in shell, a strip of figures
 * (unread, to do, and the people and units an administrator may see) and the pages and documents opened recently;
 * below them the featured capabilities, without the gradient, shadows and lifting cards DESIGN.md does not allow.
 * The template's introduction to building with a coding agent ("Bạn mô tả, Agent xây dựng") was removed at the
 * owner's request (2026-11-22): the people using the application are not the ones building it.
 */
export default function HomePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const content = guideContent(i18n.language);
  const { can: canBrowseCapabilities } = useCan(CAPABILITY_GUIDE_ACCESS);
  const palette = useCommandPalette();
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
      {/* The figures and the recent lists read the shell's inbox and palette; outside the shell they are left out. */}
      {palette ? (
        <HomeDashboard pages={palette.pages} recent={palette.recent} />
      ) : null}
      <section
        aria-labelledby='home-capabilities'
        className='flex flex-col gap-4'
      >
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div className='flex flex-col gap-1'>
            <h2
              id='home-capabilities'
              className='font-heading text-base font-semibold'
            >
              {content.home.title}
            </h2>
            {canBrowseCapabilities ? (
              <p className='text-sm text-muted-foreground'>
                {content.home.description}
              </p>
            ) : null}
          </div>
          {canBrowseCapabilities ? (
            <Link
              to={CAPABILITY_GUIDE_PATH}
              // 44px high under a finger (tablet layout, .agents/rules/shell.md).
              className='inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline pointer-coarse:min-h-11'
            >
              {format(content.home.viewAll, { count: catalog.entries.length })}
              <ArrowRightIcon className='size-4' aria-hidden />
            </Link>
          ) : null}
        </div>
        <ul className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
          {catalog.featured.map((entry) => (
            <li key={entry.id} className='flex'>
              <CapabilityCard
                entry={entry}
                content={content}
                canBrowse={canBrowseCapabilities}
              />
            </li>
          ))}
        </ul>
      </section>
    </PageContainer>
  );
}

function CapabilityCard({
  entry,
  content,
  canBrowse,
}: {
  readonly entry: CatalogEntry;
  readonly content: GuideContent;
  readonly canBrowse: boolean;
}): ReactElement {
  const text = entryContent(content, entry);
  const Icon = HOME_ICONS[entry.id] ?? SparklesIcon;

  const card = (
    <Card className='w-full transition-colors group-hover:bg-hover motion-reduce:transition-none'>
      <CardHeader className='gap-3'>
        <IconTile
          icon={Icon}
          tone={HOME_TONES[entry.id] ?? toneOf(entry.id)}
          size={32}
        />
        <div className='flex flex-col gap-1'>
          <CardTitle>{text.title}</CardTitle>
          <CardDescription className='leading-6'>
            {text.summary}
          </CardDescription>
        </div>
      </CardHeader>
      {canBrowse ? (
        <CardFooter className='mt-auto justify-between text-sm text-muted-foreground transition-colors group-hover:text-foreground'>
          {content.home.open}
          <ArrowRightIcon
            className='size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none'
            aria-hidden
          />
        </CardFooter>
      ) : null}
    </Card>
  );

  return canBrowse ? (
    <Link
      to={capabilityPath(entry.id)}
      className='group flex w-full cursor-pointer rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
    >
      {card}
    </Link>
  ) : (
    card
  );
}
