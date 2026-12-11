import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRightIcon,
  ClockIcon,
  FileTextIcon,
  Link2Icon,
  StampIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';

import { HomeBlock, ROW_LINK } from './block.js';
import { useHomeLinks } from './links.js';

/**
 * "Cần xử lý": what waits for the viewer, each row opening the list filtered to exactly those records.
 * `GET /api/accounting/homeSummary?detail=true` leaves out what the viewer may not view; a row with nothing in it is not
 * drawn.
 */
type Key =
  | 'approvals'
  | 'overdueSales'
  | 'overduePurchase'
  | 'purchaseDueSoon'
  | 'unallocatedPayments'
  | 'draftSales'
  | 'draftPurchase'
  | 'draftVouchers';

interface Figure {
  readonly count: number;
  readonly capped: boolean;
  readonly amount?: number;
  readonly oldest?: string | null;
}

interface Summary {
  readonly data: Partial<Record<Key, Figure>> & { readonly currency?: string };
}

interface Row {
  readonly key: Key;
  /** The document type whose list the row opens; the approvals have none, the inbox holds them. */
  readonly type?: string;
  /** The quick tab of that list. */
  readonly tab?: string;
  readonly icon: LucideIcon;
  readonly tone: Tone;
}

/** In the order they are shown. */
const ROWS: readonly Row[] = [
  { key: 'approvals', icon: StampIcon, tone: 'violet' },
  {
    key: 'overdueSales',
    type: 'salesInvoice',
    tab: 'overdue',
    icon: ClockIcon,
    tone: 'rose',
  },
  {
    key: 'overduePurchase',
    type: 'purchaseInvoice',
    tab: 'overdue',
    icon: ClockIcon,
    tone: 'rose',
  },
  {
    key: 'purchaseDueSoon',
    type: 'purchaseInvoice',
    tab: 'unpaid',
    icon: ClockIcon,
    tone: 'amber',
  },
  {
    key: 'unallocatedPayments',
    type: 'paymentEntry',
    tab: 'unallocated',
    icon: Link2Icon,
    tone: 'teal',
  },
  {
    key: 'draftSales',
    type: 'salesInvoice',
    tab: 'draft',
    icon: FileTextIcon,
    tone: 'blue',
  },
  {
    key: 'draftPurchase',
    type: 'purchaseInvoice',
    tab: 'draft',
    icon: FileTextIcon,
    tone: 'blue',
  },
  {
    key: 'draftVouchers',
    type: 'journalEntry',
    tab: 'draft',
    icon: FileTextIcon,
    tone: 'blue',
  },
];

const SCOPES = [
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
  'documents/journalEntry',
];

/** `YYYY-MM-DD` some days after another. */
const addDays = (day: string, days: number): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

export function HomeTodo(): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useHomeLinks();
  const summary = useListData<Summary>('accounting/homeSummary?detail=true', {
    scopes: SCOPES,
    remember: true,
  });
  const [today] = useState(() => companyToday());
  const data = summary.data?.data;
  const title = t('homeDashboard.todo.title');

  const formats = useMemo(
    () => ({
      number: new Intl.NumberFormat(i18n.language),
      money: new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: data?.currency || 'VND',
      }),
      ago: new Intl.RelativeTimeFormat(i18n.language, { numeric: 'always' }),
    }),
    [i18n.language, data?.currency],
  );

  const detail = (figure: Figure): string | undefined => {
    if (figure.amount !== undefined)
      return t('homeDashboard.todo.total', {
        amount: formats.money.format(figure.amount),
      });
    if (!figure.oldest) return undefined;
    const days = Math.round(
      (Date.parse(today) - Date.parse(companyToday(new Date(figure.oldest)))) /
        86_400_000,
    );
    return days <= 0
      ? t('homeDashboard.todo.oldestToday')
      : t('homeDashboard.todo.oldest', {
          when: formats.ago.format(-days, 'day'),
        });
  };

  if (!data)
    return (
      <HomeBlock title={title} slot='home-todo' busy={!summary.error}>
        <div className='border-t px-4 py-3'>
          {summary.error ? (
            <div className='flex flex-wrap items-center justify-between gap-2 text-sm'>
              <p role='alert'>{t('homeDashboard.loadError')}</p>
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => void summary.reload()}
              >
                {t('homeDashboard.retry')}
              </Button>
            </div>
          ) : (
            <div className='flex flex-col gap-3'>
              <Skeleton className='h-10 w-full' />
              <Skeleton className='h-10 w-full' />
            </div>
          )}
        </div>
      </HomeBlock>
    );

  const rows = ROWS.flatMap((row) => {
    const figure = data[row.key];
    if (!figure?.count) return [];
    if (!row.type)
      return [{ ...row, figure, to: '/inbox?tab=todo&kind=approval' }];
    const list = links.listPath(row.type);
    if (!list) return [];
    const query = new URLSearchParams({ tab: row.tab! });
    // Due in the next seven days: the unpaid tab narrowed to those due days.
    if (row.key === 'purchaseDueSoon')
      query.set(
        'filter',
        JSON.stringify([
          {
            field: 'dueDate',
            op: 'between',
            value: [today, addDays(today, 7)],
          },
        ]),
      );
    return [{ ...row, figure, to: `${list}?${query.toString()}` }];
  });

  return (
    <HomeBlock title={title} slot='home-todo'>
      {rows.length === 0 ? (
        <p className='border-t px-4 py-3 text-sm text-muted-foreground'>
          {t('homeDashboard.todo.none')}
        </p>
      ) : (
        <ul className='divide-y border-t'>
          {rows.map(({ key, icon, tone, figure, to }) => {
            const note = detail(figure);
            return (
              <li key={key}>
                <Link to={to} data-todo={key} className={ROW_LINK}>
                  <IconTile icon={icon} tone={tone} />
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium'>
                      {t(`homeDashboard.todo.items.${key}`)}
                    </span>
                    {note ? (
                      <span className='block text-muted-foreground'>
                        {note}
                      </span>
                    ) : null}
                  </span>
                  <span className='font-semibold tabular-nums'>
                    {formats.number.format(figure.count)}
                    {figure.capped ? '+' : ''}
                  </span>
                  <ChevronRightIcon
                    aria-hidden
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </HomeBlock>
  );
}
