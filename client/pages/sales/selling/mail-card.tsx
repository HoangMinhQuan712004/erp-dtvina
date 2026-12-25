import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Loader2,
  Reply,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { mailClock, mailDay, type QuotationMail } from './mail-words.js';

/** At most this many letters stand on the card; the rest are behind "Xem cả N thư". */
const SHOWN = 3;

export function MailSign({
  mail,
  className,
}: {
  readonly mail: QuotationMail;
  readonly className?: string;
}): ReactElement {
  if (mail.direction === 'in')
    return <Reply aria-hidden className={cn('text-primary', className)} />;
  if (mail.status === 'failed')
    return (
      <CircleAlert aria-hidden className={cn('text-destructive', className)} />
    );
  if (mail.status === 'sending')
    return (
      <Loader2
        aria-hidden
        className={cn('animate-spin text-muted-foreground', className)}
      />
    );
  return (
    <CircleCheck
      aria-hidden
      className={cn('text-tone-green-foreground', className)}
    />
  );
}

/**
 * "Thư gửi khách" in the left column, "Thư với khách" once the customer has answered (mocks tg-1, tg-8); one row on a
 * phone, under "Thông tin" (tg-6). Nothing is drawn before the first letter.
 */
export function MailCard({
  mails,
  onOpen,
}: {
  readonly mails: readonly QuotationMail[];
  readonly onOpen: (id: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!mails.length) return null;
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.mail.${key}`, options);
  const title = word(
    mails.some((mail) => mail.direction === 'in') ? 'titleBoth' : 'title',
  );
  const headline = (mail: QuotationMail): string => {
    const moment = `${mailClock(mail.at)}, ${mailDay(mail.at)}`;
    if (mail.direction !== 'in') return moment;
    return word(mail.status === 'auto' ? 'autoReplied' : 'replied', { moment });
  };
  const under = (mail: QuotationMail): ReactElement | string => {
    if (mail.direction === 'in') return mail.preview ?? mail.address;
    if (mail.status === 'sending') return word('sending');
    if (mail.status === 'failed')
      return (
        <>
          <b className='font-semibold text-destructive'>{word('failed')}</b>
          {mail.address ? `, ${mail.address}` : ''}
        </>
      );
    // Without the right to see prices the server sends no address, only the state.
    return mail.address || t('sales.docs.options.mailState.sent');
  };
  const latest = mails[0];
  return (
    <div data-short-mails data-slot='quotation-mails' className='min-w-0'>
      {/* A phone: one row that opens the newest. */}
      <button
        type='button'
        className='flex w-full cursor-pointer items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left sm:hidden'
        onClick={() => onOpen(latest.id)}
      >
        <MailSign mail={latest} className='size-5 shrink-0' />
        <span className='min-w-0 flex-1'>
          <b className='block font-semibold'>{title}</b>
          <small className='block truncate text-14 text-muted-foreground'>
            {latest.direction === 'in'
              ? headline(latest)
              : latest.status === 'sent'
                ? word('sentAt', { moment: headline(latest) })
                : latest.status === 'failed'
                  ? word('failed')
                  : word('sending')}
          </small>
        </span>
        <ChevronRight
          aria-hidden
          className='size-[18px] shrink-0 text-muted-foreground'
        />
      </button>
      <div className='overflow-hidden rounded-[14px] border border-(--short-frame,var(--border)) bg-card max-sm:hidden'>
        <p className='px-3.5 pt-2.5 pb-1.5 text-13 font-medium text-muted-foreground'>
          {title}
        </p>
        {mails.slice(0, SHOWN).map((mail) => (
          <button
            key={mail.id}
            type='button'
            data-unread={mail.unread || undefined}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2.5 border-t border-(--short-hair,var(--border)) py-2 pr-2 pl-3.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-12',
              mail.unread && 'bg-primary/8 hover:bg-primary/12',
            )}
            onClick={() => onOpen(mail.id)}
          >
            <MailSign mail={mail} className='size-[17px] shrink-0' />
            <span className='min-w-0 flex-1'>
              <b className='block truncate text-13 font-semibold'>
                {headline(mail)}
              </b>
              <small className='block truncate text-12 text-muted-foreground'>
                {under(mail)}
              </small>
            </span>
            <ChevronRight
              aria-hidden
              className='size-[15px] shrink-0 text-muted-foreground'
            />
          </button>
        ))}
        {mails.length > SHOWN ? (
          <button
            type='button'
            className='w-full cursor-pointer border-t border-(--short-hair,var(--border)) py-2 pl-3.5 text-left text-13 font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11'
            onClick={() => onOpen(mails[SHOWN].id)}
          >
            {word('all', { count: mails.length })}
          </button>
        ) : null}
      </div>
    </div>
  );
}
