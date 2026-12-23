// The job pictures are fixed SVG markup from `art.ts`.
/* oxlint-disable react/no-danger */
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Button, buttonVariants } from '#components/ui/button';
import { openState } from '#lib/subsystem';

import { useNotificationCan } from '../notifications/data.js';
import { PushReminderButton } from '../notifications/push-reminder.js';
import {
  SHOWN_JOBS,
  type Job,
  type JobKey,
  type LetterField,
} from '../settings-attention.js';
import { jobArt, type JobArt } from './art.js';
import {
  JOB_BUTTON,
  useLetterhead,
  type Letterhead,
} from './letterhead-state.js';
import { AppLogoButton, OtherImage, PhoneInput } from './letterhead.js';

/** How wide the page is: `l` 1000 and up, `m` 800, `s` 600, `p` a phone. */
export type Size = 'l' | 'm' | 's' | 'p';

const ART: Readonly<Record<JobKey, JobArt>> = {
  backup: 'backup',
  disk: 'disk',
  stuck: 'warn',
  server: 'warn',
  addPeople: 'addPeople',
  noUnits: 'people',
  heads: 'role',
  noUnit: 'people',
  noRoles: 'role',
  letterHead: 'letter',
  invitations: 'addPeople',
  push: 'list',
};

export function ArtIcon({
  art,
  size,
}: {
  readonly art: JobArt;
  readonly size: number;
}): ReactElement {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox='0 0 96 96'
      fill='none'
      strokeLinejoin='round'
      strokeLinecap='round'
      className='shrink-0'
      dangerouslySetInnerHTML={{ __html: jobArt(art) }}
    />
  );
}

export const PANEL =
  'overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm';

export function PanelHead({
  art,
  title,
  children,
}: {
  readonly art: JobArt;
  readonly title: string;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <div className='flex min-h-[52px] flex-wrap items-center gap-x-[11px] gap-y-[4px] pr-[18px] pl-[12px]'>
      <ArtIcon art={art} size={36} />
      <h2 className='text-[16px] font-[650]'>{title}</h2>
      {children}
    </div>
  );
}

function useJobText() {
  const { t } = useTranslation();
  return (job: Job) => {
    const name = (field: LetterField) =>
      t(`settingsFront.jobs.letterHead.field.${field}`);
    const note =
      job.key === 'letterHead'
        ? t('settingsFront.jobs.letterHead.note', {
            fields: (job.missing ?? []).map(name).join(', '),
          })
        : t(`settingsFront.jobs.${job.note}`, job.params);
    return {
      title: t(`settingsFront.jobs.${job.heading}`, job.params),
      note,
      button: t(`settingsFront.jobs.${job.button}`),
    };
  };
}

/** The button that does the job: a link, the letterhead's "Lưu", or the push reminder. Solid for an urgent job only. */
function Action({
  job,
  label,
  form,
  className,
}: {
  readonly job: Job;
  readonly label: string;
  readonly form?: Letterhead;
  readonly className: string;
}): ReactElement {
  const can = useNotificationCan();
  if (form)
    return (
      <Button
        type='submit'
        form={form.formId}
        variant={job.urgent ? 'default' : 'outline'}
        disabled={form.saving}
        className={cn(
          JOB_BUTTON,
          job.urgent && 'text-primary-foreground',
          className,
        )}
      >
        {label}
      </Button>
    );
  if (job.key === 'push' && can.update)
    return (
      <PushReminderButton
        variant='outline'
        className={cn(JOB_BUTTON, className)}
      />
    );
  return (
    <Link
      to={job.to}
      state={openState(null)}
      className={cn(
        buttonVariants({ variant: job.urgent ? 'default' : 'outline' }),
        JOB_BUTTON,
        job.urgent && 'text-primary-foreground',
        className,
      )}
    >
      {label}
    </Link>
  );
}

function Later({
  job,
  onLater,
  className,
}: {
  readonly job: Job;
  readonly onLater: (key: JobKey) => void;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (job.urgent || job.key === 'backup') return null;
  const title = t(`settingsFront.jobs.${job.heading}`, job.params);
  return (
    <button
      type='button'
      aria-label={t('settingsFront.jobs.laterNamed', { name: title })}
      className={cn(
        'rounded-md text-[13px] whitespace-nowrap text-muted-foreground underline-offset-[3px] outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-[44px]',
        className,
      )}
      onClick={() => onLater(job.key)}
    >
      {t('settingsFront.jobs.later')}
    </button>
  );
}

const HOT =
  'relative z-10 after:pointer-events-none after:absolute after:inset-0 after:rounded-[3px] after:ring-2 after:ring-primary after:ring-inset after:shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_12%,transparent)]';

function JobRow({
  job,
  size,
  hot,
  solid,
  onLater,
  onSaved,
}: {
  readonly job: Job;
  readonly size: Size;
  readonly hot: boolean;
  /** The one urgent row whose button is filled: a page has one filled button. */
  readonly solid: boolean;
  readonly onLater: (key: JobKey) => void;
  readonly onSaved: () => void;
}): ReactElement {
  const text = useJobText()(job);
  const letter = useLetterhead(onSaved);
  const form = job.inline ? letter : undefined;
  const phone = size === 'p';
  const acting = job.urgent && !solid ? { ...job, urgent: false } : job;
  const tile = (
    <span className='flex size-[44px] shrink-0 items-center justify-center rounded-[10px] bg-(--h-tint)'>
      <ArtIcon art={ART[job.key]} size={38} />
    </span>
  );
  const words = (
    <span className={cn('min-w-0', !phone && 'whitespace-nowrap')}>
      <span className='flex items-center gap-[8px] text-[15px] leading-[22px] font-[650]'>
        {text.title}
        {job.urgent ? <UrgentTag /> : null}
      </span>
      {form?.problem ? (
        <span
          role='alert'
          className='block text-[13px] leading-[18px] whitespace-normal text-destructive'
        >
          {form.problem}
        </span>
      ) : (
        <span className='block text-[13px] leading-[18px] text-muted-foreground'>
          {text.note}
        </span>
      )}
    </span>
  );
  const submit = form ? (
    <form id={form.formId} onSubmit={form.save} className='hidden' />
  ) : null;

  if (phone)
    return (
      <li
        data-job={job.key}
        className={cn(
          'rounded-[14px] border border-border bg-card p-[12px]',
          hot && HOT,
        )}
      >
        {submit}
        <div className='flex items-center gap-[12px]'>
          {tile}
          {words}
          <Later
            job={job}
            onLater={onLater}
            className='-my-[10px] -mr-[4px] ml-auto h-[44px] self-center px-[4px]'
          />
        </div>
        {form ? (
          <>
            {job.inline!.logo ? (
              <div className='mt-[11px] grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-[8px]'>
                <AppLogoButton form={form} className='h-[44px] w-full' />
                <OtherImage form={form} shape='button' />
              </div>
            ) : null}
            <div
              className={cn(
                'mt-[8px] grid gap-[8px]',
                job.inline!.phone && 'grid-cols-[minmax(0,1fr)_104px]',
              )}
            >
              {job.inline!.phone ? (
                <PhoneInput form={form} className='h-[44px] text-[16px]' />
              ) : null}
              <Action
                job={acting}
                label={text.button}
                form={form}
                className='h-[44px] w-full'
              />
            </div>
          </>
        ) : (
          <div className='mt-[11px] grid'>
            <Action
              job={acting}
              label={text.button}
              className='h-[44px] w-full'
            />
          </div>
        )}
      </li>
    );

  const two = size === 's' && form !== undefined;
  const controls = form ? (
    <div
      className={cn(
        'flex items-center',
        two ? 'gap-[8px]' : 'ml-auto gap-[14px]',
      )}
    >
      {job.inline!.logo ? (
        <>
          <AppLogoButton form={form} />
          <span className={cn('flex', size === 'l' && '-ml-[4px] mr-[4px]')}>
            <OtherImage form={form} shape={size === 'l' ? 'link' : 'icon'} />
          </span>
        </>
      ) : null}
      {job.inline!.phone ? (
        <PhoneInput
          form={form}
          className={cn(
            size === 'l' && 'w-[160px]',
            size === 'm' && 'w-[140px]',
            two && 'min-w-0 flex-1',
          )}
        />
      ) : null}
    </div>
  ) : null;
  return (
    <li
      data-job={job.key}
      className={cn(
        'grid border-t border-border',
        size === 's'
          ? 'grid-cols-[minmax(0,1fr)_128px_76px]'
          : 'grid-cols-[minmax(0,1fr)_152px_88px]',
        size === 'l' ? 'h-[64px]' : 'h-[72px]',
        two && 'h-[124px]',
        hot && HOT,
        hot && 'last:after:rounded-b-[15px]',
      )}
    >
      {submit}
      {two ? (
        <div className='grid min-w-0 grid-cols-[44px_minmax(0,1fr)] grid-rows-[52px_44px] items-center gap-x-[12px] p-[10px]'>
          {tile}
          {words}
          <div className='col-start-2 min-w-0'>{controls}</div>
        </div>
      ) : (
        <div className='flex min-w-0 items-center gap-[12px] pr-[16px] pl-[14px]'>
          {tile}
          {words}
          {controls}
        </div>
      )}
      <div
        className={cn(
          'flex justify-center border-l border-border px-[8px]',
          two ? 'items-end pb-[15px]' : 'items-center',
        )}
      >
        <Action
          job={acting}
          label={text.button}
          form={form}
          className={size === 's' ? 'w-[110px]' : 'w-[124px]'}
        />
      </div>
      <div className='flex items-center justify-center border-l border-border'>
        <Later job={job} onLater={onLater} />
      </div>
    </li>
  );
}

export function UrgentTag(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='inline-flex h-[22px] items-center rounded-md bg-destructive/10 px-[7px] text-[12px] font-[650] text-destructive'>
      {t('settingsFront.jobs.urgent')}
    </span>
  );
}

/** "Hiện N việc để sau": brings back what this person put off. */
export function ShowLater({
  count,
  onShow,
}: {
  readonly count: number;
  readonly onShow: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <Button
      variant='link'
      className='h-[36px] px-0 font-semibold pointer-coarse:h-[44px]'
      onClick={onShow}
    >
      {t('settingsFront.jobs.showLater', { count })}
    </Button>
  );
}

export function Jobs({
  jobs,
  later,
  size,
  hot,
  incomplete,
  onLater,
  onShowLater,
  onSaved,
  onReload,
}: {
  readonly jobs: readonly Job[];
  readonly later: number;
  readonly size: Size;
  /** The job the title pointed at. */
  readonly hot?: JobKey;
  readonly incomplete: boolean;
  readonly onLater: (key: JobKey) => void;
  readonly onShowLater: () => void;
  readonly onSaved: () => void;
  readonly onReload: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (!jobs.length && !later && !incomplete) return null;
  const shown = all ? jobs : jobs.slice(0, SHOWN_JOBS);
  const rows = shown.map((job) => (
    <JobRow
      key={job.key}
      solid={job.key === jobs.find((item) => item.urgent)?.key}
      job={job}
      size={size}
      hot={hot === job.key}
      onLater={onLater}
      onSaved={onSaved}
    />
  ));
  const rest = jobs.length - shown.length;
  const more = rest ? (
    <button
      type='button'
      className='flex h-[44px] w-full items-center justify-center gap-[4px] border-t border-border font-semibold text-primary outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset'
      onClick={() => setAll(true)}
    >
      {t('settingsFront.jobs.more', { count: rest })}
      <ChevronDown aria-hidden className='size-[15px]' />
    </button>
  ) : null;
  const unread = incomplete ? (
    <p
      role='status'
      className='flex flex-wrap items-center gap-[8px] border-t border-border px-[14px] py-[6px] text-[13px] text-muted-foreground'
    >
      {t('settingsFront.failed.jobs')}
      <Button
        variant='link'
        size='sm'
        className='px-0 pointer-coarse:h-[44px]'
        onClick={onReload}
      >
        <RefreshCw aria-hidden />
        {t('settingsFront.failed.retry')}
      </Button>
    </p>
  ) : null;
  const restore = <ShowLater count={later} onShow={onShowLater} />;
  if (size === 'p')
    return (
      <section
        aria-label={t('settingsFront.jobs.title')}
        className='space-y-[10px]'
      >
        {jobs.length ? <ul className='space-y-[10px]'>{rows}</ul> : null}
        {more}
        {unread}
        {restore}
      </section>
    );
  return (
    <section aria-label={t('settingsFront.jobs.title')} className={PANEL}>
      <PanelHead art='list' title={t('settingsFront.jobs.title')}>
        <span className='ml-auto'>{restore}</span>
      </PanelHead>
      <ul>{rows}</ul>
      {more}
      {unread}
    </section>
  );
}
