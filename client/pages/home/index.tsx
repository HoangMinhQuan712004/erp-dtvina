import { useTranslation } from '@nocobase/i18n/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { CAPABILITY_GUIDE_ACCESS } from '@nocobase/app-plugin-foundation/client';
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  MessageSquareTextIcon,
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
import { cn } from 'cn';

import applicationManifest from '../../../package.json' with { type: 'json' };

import { useCommandPalette } from '#components/command-palette';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { TONE_CLASSES, toneOf, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#components/ui/card';

import { HomeDashboard } from './dashboard.js';
import { useCopy } from './use-copy.js';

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

/** The tone of the agent introduction: the AI capability's magenta. */
const AGENT_TONE: Tone = 'magenta';

const STEPS = ['describe', 'build', 'review'] as const;

/**
 * The landing page. Application change (docs/design/visual-language.md, bước 3; storage/ui-workflow/visual-redo-a1/
 * design.md): a page header in the Home tone with today's date, then, inside the signed-in shell, a strip of figures
 * (unread, to do, and the people and units an administrator may see) and the pages and documents opened recently;
 * below them the template's introduction to building with an agent and the featured capabilities, without the
 * gradient, shadows and lifting cards DESIGN.md does not allow.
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
      <AgentIntro />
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

/** Development here happens by asking a coding agent, which the steps and sample show. */
function AgentIntro(): ReactElement {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  const example = t('home.example.text');
  const tone = TONE_CLASSES[AGENT_TONE];

  return (
    <section
      aria-labelledby='home-agent'
      className='grid gap-8 rounded-xl border border-border bg-card p-6 md:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center'
    >
      <div className='flex flex-col gap-6'>
        <div className='flex flex-col gap-3'>
          {/* The product name as a chip beside its tagline, replacing the system copy's dotted `home.platform` line (owner
              rule 2026-11-20: no dot separators). A chip with small corners: identity, not a status pill. */}
          <p className='flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground'>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[calc(var(--radius)*0.45)] px-2 py-0.5',
                tone.soft,
              )}
            >
              <SparklesIcon className='size-3.5' aria-hidden />
              {t('home.platformName')}
            </span>
            <span>{t('home.platformTagline')}</span>
          </p>
          <h2
            id='home-agent'
            className='font-heading text-2xl font-semibold tracking-[-0.03em] text-balance md:text-3xl'
          >
            {t('home.title')}
          </h2>
          <p className='text-base leading-7 text-muted-foreground'>
            {t('home.description')}
          </p>
        </div>
        <ol className='flex flex-col gap-3'>
          {STEPS.map((step, index) => (
            <li key={step} className='flex gap-3'>
              {/* The steps are a sequence, so they are numbered; the number sits on the agent's tone. */}
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-sm text-xs font-semibold tabular-nums',
                  tone.soft,
                )}
              >
                {index + 1}
              </span>
              <div className='flex flex-col gap-0.5'>
                <span className='text-sm font-medium'>
                  {t(`home.steps.${step}.title`)}
                </span>
                <span className='text-sm text-muted-foreground'>
                  {t(`home.steps.${step}.description`)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <figure className='flex flex-col overflow-hidden rounded-lg border border-border bg-card'>
        <figcaption className='flex items-center justify-between gap-2 border-b border-border px-4 py-2.5'>
          <span className='flex items-center gap-2 text-sm font-medium'>
            <IconTile
              icon={MessageSquareTextIcon}
              tone={AGENT_TONE}
              size={24}
            />
            {t('home.example.title')}
          </span>
          <Button variant='ghost' size='sm' onClick={() => void copy(example)}>
            {copied ? (
              <CheckIcon data-icon='inline-start' />
            ) : (
              <CopyIcon data-icon='inline-start' />
            )}
            {copied ? t('home.prompt.copiedShort') : t('home.prompt.copy')}
          </Button>
        </figcaption>
        <p className='bg-muted px-4 py-4 text-sm leading-7 whitespace-pre-line'>
          {example}
        </p>
        <p className='border-t border-border px-4 py-2.5 text-xs text-muted-foreground'>
          {t('home.example.hint')}
        </p>
      </figure>
    </section>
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
