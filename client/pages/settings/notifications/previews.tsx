import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { BellRing, Inbox, Scissors } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';

import {
  CHANNEL_KEYS,
  PUSH_BODY_VISIBLE,
  sampleRuns,
  textOf,
  type ChannelKey,
  type ContentVariable,
  type SampleRun,
  type Scenario,
  type Text,
} from './model.js';
import { ChannelName } from './parts.js';

export interface PreviewContent {
  readonly title: string;
  readonly body: string;
  readonly variables: readonly ContentVariable[];
  readonly appended: readonly Text[];
  readonly titleWarn: number;
}

const EMAIL_LINK = 'notificationSettings.appended.emailLink';

/** The parts the system adds that a channel shows: the email's own link is drawn by the email preview itself. */
function appendedFor(
  items: readonly Text[],
  channel: ChannelKey,
): readonly Text[] {
  return items
    .filter((item) => typeof item === 'string' || item.key !== EMAIL_LINK)
    .filter(() => channel !== 'push');
}

/** Runs of sample text; what a variable filled in is tinted, so the reader sees which words the system supplies. */
function Runs({ runs }: { readonly runs: readonly SampleRun[] }): ReactElement {
  return (
    <>
      {runs.map((run, index) =>
        run.filled ? (
          <mark
            key={index}
            className='rounded-sm bg-tone-blue-surface text-inherit'
          >
            {run.text}
          </mark>
        ) : (
          <span key={index}>{run.text}</span>
        ),
      )}
    </>
  );
}

/** Text cut where a phone cuts it: the rest stays, faded, after a scissors mark. */
function CutRuns({
  runs,
  visible,
  label,
}: {
  readonly runs: readonly SampleRun[];
  readonly visible: number;
  readonly label: string;
}): ReactElement {
  const shown: SampleRun[] = [];
  const hidden: SampleRun[] = [];
  let used = 0;
  for (const run of runs) {
    if (used >= visible) hidden.push(run);
    else if (used + run.text.length <= visible) shown.push(run);
    else {
      const cut = visible - used;
      shown.push({ ...run, text: run.text.slice(0, cut) });
      hidden.push({ ...run, text: run.text.slice(cut) });
    }
    used += run.text.length;
  }
  return (
    <>
      <Runs runs={shown} />
      {hidden.length ? (
        <>
          <span
            data-slot='push-cut'
            className='mx-0.5 inline-flex translate-y-0.5 items-center text-tone-orange-foreground'
            title={label}
          >
            <Scissors aria-hidden className='size-3.5' />
            <span className='sr-only'>{label}</span>
          </span>
          <span className='opacity-45'>
            <Runs runs={hidden} />
          </span>
        </>
      ) : null}
    </>
  );
}

/** System-added sentences, light and marked "added automatically". */
function Appended({
  items,
  variables,
}: {
  readonly items: readonly Text[];
  readonly variables: readonly ContentVariable[];
}): ReactElement | null {
  const { t } = useTranslation();
  if (!items.length) return null;
  return (
    <span className='mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground'>
      {items.map((item, index) => (
        <span key={index}>
          <Runs runs={sampleRuns(textOf(t, item), variables)} />
        </span>
      ))}
      <AddedTag />
    </span>
  );
}

function AddedTag(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='rounded-[calc(var(--radius)*0.45)] border border-dashed px-1.5 text-[0.6875rem] leading-4 text-muted-foreground'>
      {t('notificationSettings.preview.added')}
    </span>
  );
}

function Frame({
  channel,
  off,
  children,
}: {
  readonly channel: ChannelKey;
  readonly off: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('notificationSettings.preview.of', {
        channel: t(`notificationSettings.channel.${channel}`),
      })}
      className='grid min-w-0 gap-2'
    >
      <span className='flex flex-wrap items-center justify-between gap-2 text-sm font-medium'>
        <ChannelName channel={channel} />
        {off ? (
          <StatusBadge tone='neutral' size='sm'>
            {t('notificationSettings.preview.off')}
          </StatusBadge>
        ) : null}
      </span>
      <div className={cn('min-w-0', off && 'opacity-55')}>{children}</div>
    </section>
  );
}

/**
 * The three channel previews (docs/design/notification-settings.md, "Sửa trên giao diện"), drawn like the real thing:
 * a message card as the inbox lists it, a lock-screen push banner with the place a phone cuts it, and an email with
 * its subject line and the link the system adds. Samples replace the variables as the person types; nothing is sent
 * to the server for it. A channel the scenario never uses has no preview; one that does not send now is faded.
 */
export function ChannelPreviews({
  scenario,
  content,
}: {
  readonly scenario: Scenario;
  readonly content: PreviewContent;
}): ReactElement {
  const { t } = useTranslation();
  const title = sampleRuns(content.title, content.variables);
  const body = sampleRuns(content.body, content.variables);
  const host = typeof window === 'undefined' ? '' : window.location.host;
  const channels = CHANNEL_KEYS.filter(
    (key) => scenario.channels[key].supported,
  );
  return (
    <div className='grid min-w-0 gap-5'>
      {channels.map((channel) => {
        const off = !scenario.channels[channel].effective;
        if (channel === 'inbox')
          return (
            <Frame key={channel} channel={channel} off={off}>
              <div className='flex min-w-0 gap-3 rounded-lg border bg-card p-3 text-sm'>
                <IconTile icon={Inbox} tone='rose' size={32} />
                <span className='grid min-w-0 flex-1 gap-1'>
                  <span className='flex min-w-0 items-baseline justify-between gap-2'>
                    <span className='min-w-0 font-semibold break-words'>
                      <Runs runs={title} />
                    </span>
                    <span className='shrink-0 text-xs text-muted-foreground'>
                      {t('notificationSettings.preview.justNow')}
                    </span>
                  </span>
                  <span className='text-muted-foreground break-words whitespace-pre-wrap'>
                    <Runs runs={body} />
                    <Appended
                      items={appendedFor(content.appended, 'inbox')}
                      variables={content.variables}
                    />
                  </span>
                </span>
              </div>
            </Frame>
          );
        if (channel === 'push')
          return (
            <Frame key={channel} channel={channel} off={off}>
              {/* A phone's lock screen: the device frame is drawn with the theme's foreground so it reads as hardware. */}
              <div className='mx-auto w-full max-w-sm rounded-[1.75rem] bg-foreground/90 p-3 pb-6'>
                <div className='mb-3 text-center text-[0.6875rem] font-medium text-background/80 tabular-nums'>
                  09:41
                </div>
                <div className='grid gap-1 rounded-2xl bg-card/95 p-3 text-sm shadow-sm'>
                  <span className='flex items-center justify-between gap-2 text-xs text-muted-foreground'>
                    <span className='flex min-w-0 items-center gap-1.5'>
                      <BellRing aria-hidden className='size-3.5 shrink-0' />
                      <span className='truncate'>{host}</span>
                    </span>
                    <span>{t('notificationSettings.preview.now')}</span>
                  </span>
                  <span className='font-semibold break-words'>
                    <CutRuns
                      runs={title}
                      visible={content.titleWarn}
                      label={t('notificationSettings.preview.cutHere')}
                    />
                  </span>
                  <span className='break-words whitespace-pre-wrap'>
                    <CutRuns
                      runs={body}
                      visible={PUSH_BODY_VISIBLE}
                      label={t('notificationSettings.preview.cutHere')}
                    />
                  </span>
                </div>
              </div>
              <p className='mt-2 flex items-center gap-1 text-xs text-muted-foreground'>
                <Scissors
                  aria-hidden
                  className='size-3.5 text-tone-orange-foreground'
                />
                {t('notificationSettings.preview.cutNote', {
                  title: content.titleWarn,
                  body: PUSH_BODY_VISIBLE,
                })}
              </p>
            </Frame>
          );
        return (
          <Frame key={channel} channel={channel} off={off}>
            <div className='overflow-hidden rounded-lg border bg-card text-sm'>
              <div className='grid gap-1 border-b bg-muted px-3 py-2'>
                <span className='flex min-w-0 gap-2'>
                  <span className='w-14 shrink-0 text-muted-foreground'>
                    {t('notificationSettings.preview.subject')}
                  </span>
                  <span className='min-w-0 font-semibold break-words'>
                    <Runs runs={title} />
                  </span>
                </span>
                <span className='flex min-w-0 gap-2 text-xs'>
                  <span className='w-14 shrink-0 text-muted-foreground'>
                    {t('notificationSettings.preview.to')}
                  </span>
                  <span className='min-w-0 text-muted-foreground'>
                    {t('notificationSettings.preview.recipient')}
                  </span>
                </span>
              </div>
              <div className='grid gap-3 px-3 py-3'>
                <p className='break-words whitespace-pre-wrap'>
                  <Runs runs={body} />
                  <Appended
                    items={appendedFor(content.appended, 'email')}
                    variables={content.variables}
                  />
                </p>
                <p className='flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground'>
                  <span className='break-all underline underline-offset-2'>
                    {host
                      ? `https://${host}/…`
                      : t('notificationSettings.preview.link')}
                  </span>
                  <AddedTag />
                </p>
              </div>
            </div>
          </Frame>
        );
      })}
    </div>
  );
}
