import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BanknoteIcon,
  BoxesIcon,
  FileTextIcon,
  PlusIcon,
  ReceiptTextIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { HeroArt, type ArtName } from './art.js';
import { Tile } from './block.js';
import { useHomeLinks } from './links.js';
import { dayPart, givenName, type QuickItem } from './model.js';
import { useFeatureOff } from '#lib/features';

/** What a quick-create button is drawn with, by the type it creates; any other type has a plus. */
const QUICK_ICONS: Readonly<Record<string, LucideIcon>> = {
  salesInvoice: ReceiptTextIcon,
  purchaseInvoice: ReceiptTextIcon,
  paymentEntry: BanknoteIcon,
  journalEntry: FileTextIcon,
  customer: UsersIcon,
  supplier: UsersIcon,
  item: BoxesIcon,
};

const SCOPES = [
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
  'documents/journalEntry',
];

/**
 * The greeting strip: the day, the greeting by name, then (in the everyday page) the card "làm trước" and "Tạo nhanh".
 * While the first setup is open the strip is the slim one: the greeting and one line of what is left. The picture is on
 * the right from 768px and not drawn, not even loaded, under it.
 */
export function Hero({
  children,
  note,
  art = 'approve',
  quick = true,
}: {
  /** The card "làm trước" (the everyday page only). */
  readonly children?: ReactNode;
  /** One line under the greeting (the setup). */
  readonly note?: string;
  readonly art?: ArtName;
  readonly quick?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { session } = useAuthentication();
  // The day the page was opened; a page left open overnight shows it until the next visit.
  const [now] = useState(() => new Date());
  const today = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'full',
  }).format(now);
  const name = givenName(session?.user.name ?? '');
  const part = dayPart(now.getHours());
  return (
    <section
      data-slot='home-hero'
      aria-label={t('navigation.home')}
      className='relative min-w-0 overflow-hidden rounded-xl border bg-muted px-4 py-4 md:px-5'
    >
      <HeroArt name={art} className={note ? 'inset-y-2' : undefined} />
      <div
        className={
          note
            ? 'relative md:pr-60 lg:pr-80'
            : 'relative md:pr-60 lg:pr-[19rem]'
        }
      >
        <p className='text-sm text-muted-foreground'>{today}</p>
        <h1 className='font-heading text-28 font-semibold'>
          {name
            ? t(`homeDashboard.hero.${part}`, { name })
            : t('homeDashboard.hero.plain')}
        </h1>
        {note ? (
          <p className='mt-2 text-sm text-muted-foreground'>{note}</p>
        ) : null}
        {children || quick ? (
          // A grid, not a wrapping row: from 1280px the card takes what "Tạo nhanh" leaves, below it they stack. Whether the
          // buttons wrapped under the card used to depend on their width, which the placeholder only guessed, and the strip
          // changed height when they arrived (CLS).
          <div className='mt-3 grid gap-x-5 gap-y-3 min-[1280px]:grid-cols-[minmax(0,40rem)_auto] min-[1280px]:items-end'>
            {children ? <div className='min-w-0'>{children}</div> : null}
            {quick ? <QuickCreate /> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** "Tạo nhanh": up to three kinds of document the person writes most, each opening its create page. */
function QuickCreate(): ReactElement | null {
  const { t } = useTranslation();
  const links = useHomeLinks();
  const noAccounting = useFeatureOff('accounting');
  const read = useListData<{ data: readonly QuickItem[] }>(
    'accounting/homeQuickCreate',
    { scopes: SCOPES, remember: true, active: !noAccounting },
  );
  const items = useMemo(
    () =>
      (read.data?.data ?? []).flatMap((item) => {
        const path = links.creates.find((c) => c.type === item.type)?.path;
        return path ? [{ ...item, path }] : [];
      }),
    [read.data, links],
  );
  // A block that failed or has nothing to offer leaves no hole: the rest of the strip is as it was.
  if (noAccounting || read.error || (read.data && items.length === 0))
    return null;
  return (
    <div data-slot='home-quick' className='min-w-0 max-md:hidden'>
      <p className='mb-1.5 text-xs font-semibold text-muted-foreground'>
        {t('homeDashboard.quick.title')}
      </p>
      <div className='flex flex-wrap gap-2'>
        {read.data ? (
          items.map((item) => (
            <Link
              key={item.type}
              to={item.path}
              className='inline-flex min-h-10 items-center gap-2 pointer-coarse:min-h-11 rounded-md border bg-card px-2.5 text-sm font-medium outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
            >
              <Tile
                icon={QUICK_ICONS[item.type] ?? PlusIcon}
                size='sm'
                accent
              />
              {t(item.title)}
            </Link>
          ))
        ) : (
          <div className='flex gap-2'>
            {[28, 32, 36].map((width) => (
              <Skeleton
                key={width}
                style={{ width: `${width / 4}rem` }}
                className='h-10 max-w-full pointer-coarse:h-11'
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * On a phone "Tạo nhanh" is a bar fixed above the bottom edge instead of a row in the strip: the same buttons, in thumb
 * reach, under the content (ghi-chu.md, ảnh 4 ở 390).
 */
export function QuickBar(): ReactElement | null {
  const { t } = useTranslation();
  const links = useHomeLinks();
  const noAccounting = useFeatureOff('accounting');
  const read = useListData<{ data: readonly QuickItem[] }>(
    'accounting/homeQuickCreate',
    { scopes: SCOPES, remember: true, active: !noAccounting },
  );
  const items = (read.data?.data ?? []).flatMap((item) => {
    const path = links.creates.find((c) => c.type === item.type)?.path;
    return path ? [{ ...item, path }] : [];
  });
  if (noAccounting || !items.length) return null;
  return (
    <nav
      aria-label={t('homeDashboard.quick.title')}
      data-slot='home-quick-bar'
      className='sticky bottom-0 z-10 -mx-4 border-t bg-card px-3 pt-2 pb-3 md:hidden'
    >
      <p className='mb-1 text-xs font-semibold text-muted-foreground'>
        {t('homeDashboard.quick.title')}
      </p>
      <div className='grid auto-cols-fr grid-flow-col gap-2'>
        {items.map((item) => (
          <Link
            key={item.type}
            to={item.path}
            title={t(item.title)}
            className='flex min-h-16 flex-col items-center justify-center gap-1 rounded-md border bg-card px-1 text-center text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
          >
            <Tile icon={QUICK_ICONS[item.type] ?? PlusIcon} size='sm' accent />
            {/* Two lines on purpose ("Chứng từ thanh toán" is two words wide at 390); the box is two lines high for every
                button so the row stays level, and the full title is also the `title`. */}
            <span className='flex h-8 items-center'>
              <span className='line-clamp-2 leading-4 text-balance'>
                {t(item.title)}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
