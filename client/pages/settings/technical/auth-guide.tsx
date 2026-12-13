import { copyText, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CopyIcon, ExternalLinkIcon, GlobeIcon } from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button, buttonVariants } from '#components/ui/button';
import { cn } from 'cn';

import { callbackUrl, GUIDE_PATHS } from './auth-model.js';
import { DetailSheet } from './detail-sheet.js';

type Who = 'existing' | 'anyone';

/** One numbered step, with the person who does it named beside its title. */
function Step({
  number,
  title,
  who,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly who: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <li className='flex gap-3'>
      <span
        aria-hidden
        className='mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary'
      >
        {number}
      </span>
      <div className='flex min-w-0 flex-1 flex-col gap-2'>
        <h3 className='flex flex-wrap items-center gap-2 font-semibold'>
          {title}
          <StatusBadge dot={false} size='sm' tone='info'>
            {who}
          </StatusBadge>
        </h3>
        {children}
      </div>
    </li>
  );
}

/**
 * "Bật đăng nhập bằng Google" (xac-thuc/ghi-chu.md): who does it, how long, what it needs, then four steps, each with the
 * person who does it. It opens from the "Cách bật" of the Google and Microsoft row (`?guide=social`) and ends in the
 * message to hand to whoever deploys the application. The technical guide stays the plugin's own page, linked from the
 * foot. The return address is this application's own, read from the address the page is open at.
 */
export function GoogleGuide({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [who, setWho] = useState<Who>('existing');
  const nameId = useId();
  const callback = callbackUrl('google', window.location);
  const copy = (text: string) =>
    void copyText(text).then((ok) =>
      toaster.show({
        type: ok ? 'success' : 'error',
        title: ok
          ? t('technical.auth.google.copied')
          : t('technical.common.copyFailed'),
      }),
    );
  const message = t('technical.auth.google.message', {
    callback,
    who: t(`technical.auth.google.who.${who}.title`),
  });
  return (
    <DetailSheet
      open={open}
      onClose={onClose}
      title={
        <span className='flex items-center gap-2'>
          <IconTile icon={GlobeIcon} tone='magenta' size={24} />
          {t('technical.auth.google.title')}
        </span>
      }
      badge={
        <StatusBadge dot={false} size='sm'>
          {t('technical.auth.statuses.notConfigured')}
        </StatusBadge>
      }
      actions={
        <>
          <Link
            to={GUIDE_PATHS.social ?? '/settings'}
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {t('technical.auth.google.technical')}
            <ExternalLinkIcon aria-hidden className='size-4' />
          </Link>
          <Button onClick={() => copy(message)}>
            <CopyIcon aria-hidden data-icon='inline-start' />
            {t('technical.auth.google.copyMessage')}
          </Button>
        </>
      }
    >
      <dl className='grid gap-3 rounded-lg border p-3 sm:grid-cols-3'>
        {(['who', 'time', 'needs'] as const).map((key) => (
          <div key={key} className='flex flex-col gap-0.5'>
            <dt className='text-xs text-muted-foreground'>
              {t(`technical.auth.google.facts.${key}.label`)}
            </dt>
            <dd className='font-medium'>
              {t(`technical.auth.google.facts.${key}.value`)}
            </dd>
          </div>
        ))}
      </dl>
      <ol className='flex flex-col gap-5'>
        <Step
          number={1}
          title={t('technical.auth.google.step1.title')}
          who={t('technical.auth.google.step1.who')}
        >
          <p className='text-muted-foreground'>
            {t('technical.auth.google.step1.body')}
          </p>
          <div className='flex items-center gap-2 rounded-md border bg-muted/40 p-2'>
            <code className='min-w-0 flex-1 text-xs break-all'>{callback}</code>
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={() => copy(callback)}
            >
              <CopyIcon aria-hidden data-icon='inline-start' />
              {t('technical.auth.google.copy')}
            </Button>
          </div>
          <p className='text-muted-foreground'>
            {t('technical.auth.google.step1.secret')}
          </p>
        </Step>
        <Step
          number={2}
          title={t('technical.auth.google.step2.title')}
          who={t('technical.auth.google.step2.who')}
        >
          <div role='radiogroup' className='flex flex-col gap-2'>
            {(['existing', 'anyone'] as const).map((key) => (
              <label
                key={key}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 pointer-coarse:min-h-11',
                  who === key && 'border-primary bg-primary/5',
                )}
              >
                <input
                  type='radio'
                  name={nameId}
                  checked={who === key}
                  onChange={() => setWho(key)}
                  className='mt-1 accent-primary'
                />
                <span className='flex flex-col'>
                  <span className='font-medium'>
                    {t(`technical.auth.google.who.${key}.title`)}
                  </span>
                  <span className='text-muted-foreground'>
                    {t(`technical.auth.google.who.${key}.body`)}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </Step>
        <Step
          number={3}
          title={t('technical.auth.google.step3.title')}
          who={t('technical.auth.google.step3.who')}
        >
          <p className='text-muted-foreground'>
            {t('technical.auth.google.step3.body')}
          </p>
        </Step>
        <Step
          number={4}
          title={t('technical.auth.google.step4.title')}
          who={t('technical.auth.google.step4.who')}
        >
          <p className='text-muted-foreground'>
            {t('technical.auth.google.step4.body')}
          </p>
          <span className='inline-flex w-fit items-center gap-2 rounded-md border bg-card px-3 py-1.5 font-medium'>
            <b aria-hidden className='text-primary'>
              G
            </b>
            {t('technical.auth.google.step4.button')}
          </span>
        </Step>
      </ol>
    </DetailSheet>
  );
}
