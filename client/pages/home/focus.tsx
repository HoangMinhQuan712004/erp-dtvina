import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheckIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { buttonVariants } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { companyToday } from '#lib/company-day';

import { Line, Tile } from './block.js';
import { useMoney } from './format.js';
import { useHomeLinks } from './links.js';
import type { Figure, HomeSummary, Welcome, WorkKey } from './model.js';
import { WORK, useWorkTarget } from './work.js';

/** The card of the greeting strip: the one thing to do first, with a button that opens it. */
const CARD =
  'flex min-h-25 min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card px-4 py-3.5';

/** `hôm qua`, `3 ngày trước`, `thứ Bảy`: how long ago a moment was, in the person's language. */
function useAgo(): (moment: string | null | undefined) => string {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const relative = new Intl.RelativeTimeFormat(i18n.language, {
      numeric: 'auto',
    });
    const weekday = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
    });
    return (moment) => {
      if (!moment) return '';
      const at = new Date(moment);
      const days = Math.round(
        (Date.parse(companyToday()) - Date.parse(companyToday(at))) /
          86_400_000,
      );
      // The words stand inside a sentence; ICU writes Vietnamese "Hôm nay" with a capital. A weekday keeps its own.
      const words = (): string => {
        const text = relative.format(-days, 'day');
        return text.charAt(0).toLocaleLowerCase(i18n.language) + text.slice(1);
      };
      if (days <= 1) return words();
      return days < 7 ? weekday.format(at) : words();
    };
  }, [i18n.language]);
}

export function FocusSkeleton(): ReactElement {
  return (
    <div className={CARD} aria-busy>
      <Skeleton className='size-11 rounded-lg' />
      <div className='min-w-0 flex-1 basis-48'>
        <p className='text-16 font-semibold'>
          <Line className='w-3/4' />
        </p>
        <p className='text-sm'>
          <Line className='w-1/2' />
        </p>
        {/* The line of who is waiting (the commonest card has it): the card is as tall as it will be. */}
        <p className='mt-1 h-6 text-sm'>
          <Line className='w-2/3' />
        </p>
      </div>
      {/* The button of the real card, so the wrapped layout at phone width is as high as the card that replaces this. */}
      <Skeleton className='h-8 w-28 pointer-coarse:h-11 max-sm:w-full' />
    </div>
  );
}

export function FocusCard({
  summary,
  focus,
  welcome,
}: {
  readonly summary: HomeSummary;
  readonly focus: WorkKey | null;
  readonly welcome: Welcome | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const links = useHomeLinks();
  const target = useWorkTarget();
  const ago = useAgo();
  const money = useMoney(summary.currency);

  if (!focus) return <NothingWaiting welcome={welcome} />;

  const figure = summary[focus] as Figure;
  const returnedBy = summary.focus?.returnedBy;
  let title = t('homeDashboard.focus.generic', {
    what: t(`homeDashboard.todo.items.${focus}`),
    count: figure.count,
  });
  let meta = '';
  let person: { id: string; name: string } | undefined;
  let who = '';
  let to = target(focus);
  let action = t('homeDashboard.focus.open');
  let accessory: ReactElement | null = null;

  if (focus === 'approvals') {
    title = t('homeDashboard.focus.approvals', { count: figure.count });
    meta = [
      figure.amount !== undefined
        ? t('homeDashboard.focus.total', {
            amount: money.withUnit(figure.amount),
          })
        : '',
      figure.oldest
        ? t('homeDashboard.focus.since', { when: ago(figure.oldest) })
        : '',
    ]
      .filter(Boolean)
      .join(', ');
    const people = figure.submitters ?? [];
    const rest = (figure.submitterCount ?? people.length) - 1;
    if (people[0]) {
      who =
        rest > 0
          ? t('homeDashboard.focus.submittersMore', {
              name: people[0].name,
              count: rest,
            })
          : t('homeDashboard.focus.submittersOne', { name: people[0].name });
      accessory = (
        <span className='flex -space-x-1.5'>
          {people.map((p) => (
            <PersonAvatar
              key={p.id}
              id={p.id}
              name={p.name}
              size={24}
              decorative
              className='ring-2 ring-card'
            />
          ))}
        </span>
      );
    }
    action = t('homeDashboard.focus.approve');
  } else if (focus === 'returned') {
    const one = figure.count === 1 && returnedBy;
    title = one
      ? t('homeDashboard.focus.returnedOne', {
          type: t(returnedBy.typeTitle),
          number: returnedBy.number ?? '',
        })
      : t('homeDashboard.focus.returned', { count: figure.count });
    if (returnedBy?.reason)
      meta = t('homeDashboard.focus.reason', { reason: returnedBy.reason });
    if (returnedBy?.by) {
      person = returnedBy.by;
      who = t('homeDashboard.focus.returnedBy', {
        name: returnedBy.by.name,
        when: ago(returnedBy.at),
      });
      accessory = (
        <PersonAvatar id={person.id} name={person.name} size={24} decorative />
      );
    }
    if (one)
      to =
        links.recordPath(returnedBy.type, returnedBy.recordId) ?? target(focus);
    action = t('homeDashboard.focus.fix');
  } else if (focus === 'unclaimed') {
    title = t('homeDashboard.focus.unclaimed', { count: figure.count });
  } else if (focus === 'assigned') {
    title = t('homeDashboard.focus.assigned', { count: figure.count });
    meta = figure.dueToday
      ? t('homeDashboard.todo.dueToday', { count: figure.dueToday })
      : '';
  } else if (figure.amount !== undefined) {
    meta = t('homeDashboard.focus.total', {
      amount: money.withUnit(figure.amount),
    });
  }
  const Icon = WORK[focus].icon;
  return (
    <div className={CARD} data-slot='home-focus' data-focus={focus}>
      <Tile icon={Icon} size='lg' accent />
      <div className='min-w-0 flex-1 basis-48'>
        <p className='text-16 font-semibold text-balance'>{title}</p>
        {meta ? <p className='text-sm text-muted-foreground'>{meta}</p> : null}
        {who ? (
          <p className='mt-1 flex items-center gap-2 text-sm text-muted-foreground'>
            {accessory}
            <span className='min-w-0'>{who}</span>
          </p>
        ) : null}
      </div>
      {to ? (
        <Link
          to={to}
          className={cn(
            buttonVariants(),
            'pointer-coarse:min-h-11 max-sm:w-full',
          )}
        >
          {action}
        </Link>
      ) : null}
    </div>
  );
}

/** Nothing waits for the person: where they belong, and who leads it, when the organisation knows. */
function NothingWaiting({
  welcome,
}: {
  readonly welcome: Welcome | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const unit = welcome?.unit;
  const text = unit
    ? unit.isHead
      ? t('homeDashboard.focus.noneHead', { unit: unit.title })
      : unit.head
        ? t('homeDashboard.focus.noneUnit', {
            unit: unit.title,
            head: unit.head.name,
          })
        : t('homeDashboard.focus.noneUnitOnly', { unit: unit.title })
    : '';
  return (
    <div className={CARD} data-slot='home-focus' data-focus='none'>
      <Tile icon={CircleCheckIcon} size='lg' accent />
      <div className='min-w-0 flex-1 basis-48'>
        <p className='text-16 font-semibold'>{t('homeDashboard.focus.none')}</p>
        <p className='text-sm text-muted-foreground'>
          {text} {t('homeDashboard.focus.noneMore')}
        </p>
      </div>
    </div>
  );
}
