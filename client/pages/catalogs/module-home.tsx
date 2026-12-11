import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { TONE_CLASSES, type Tone } from '#components/tone';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { useCatalogLinks } from './links.js';
import type { CatalogModuleKey } from './config.js';

/**
 * "Cần chú ý" of the module overviews (docs/design/accounting-ui.md, "Làm lại 4", "Trang chủ phân hệ"): the counts that
 * need a person, each a link to the list already filtered. `GET /api/accounting/homeSummary` omits a figure the caller may
 * not view; a module with no figure of its own, or a viewer with none, gets no block.
 */

type SummaryKey =
  | 'overdueSales'
  | 'draftSales'
  | 'unallocatedPayments'
  | 'draftVouchers'
  | 'purchaseDueSoon'
  | 'draftPurchase';
interface Summary {
  readonly data: Partial<
    Record<SummaryKey, { readonly count: number; readonly capped: boolean }>
  >;
}

/**
 * What each figure opens: the document type's list on the tab that holds exactly those records. `tab` is the quick tab of
 * that list (the tab values of the invoice and payment lists); the due-soon figure opens "Chưa thanh toán", the nearest
 * tab (ERPNext has no "due in 7 days" list filter in its standard list either).
 */
const ATTENTION: Readonly<
  Record<
    SummaryKey,
    {
      readonly type: string;
      readonly tab: string;
      readonly modules: readonly CatalogModuleKey[];
      /** The colour of its count: overdue, soon due or left over, or merely unfinished. */
      readonly tone: Tone;
    }
  >
> = {
  overdueSales: {
    type: 'salesInvoice',
    tab: 'overdue',
    modules: ['accounting', 'sales'],
    tone: 'rose',
  },
  draftSales: {
    type: 'salesInvoice',
    tab: 'draft',
    modules: ['accounting', 'sales'],
    tone: 'blue',
  },
  unallocatedPayments: {
    type: 'paymentEntry',
    tab: 'unallocated',
    modules: ['accounting', 'sales', 'purchasing'],
    tone: 'amber',
  },
  draftVouchers: {
    type: 'journalEntry',
    tab: 'draft',
    modules: ['accounting'],
    tone: 'blue',
  },
  purchaseDueSoon: {
    type: 'purchaseInvoice',
    tab: 'unpaid',
    modules: ['accounting', 'purchasing'],
    tone: 'amber',
  },
  draftPurchase: {
    type: 'purchaseInvoice',
    tab: 'draft',
    modules: ['accounting', 'purchasing'],
    tone: 'blue',
  },
};

/** The frame of the two blocks beside the flows. */
export const CARD = 'flex min-w-0 flex-col rounded-xl border bg-card p-2 pt-3';

export function ModuleAttention({
  module,
}: {
  readonly module: CatalogModuleKey;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks(module);
  const scopes = useMemo(
    () => [
      'documents/salesInvoice',
      'documents/purchaseInvoice',
      'documents/paymentEntry',
      'documents/journalEntry',
    ],
    [],
  );
  const summary = useListData<Summary>('accounting/homeSummary', {
    scopes,
    remember: true,
  });
  const format = (count: number, capped: boolean) =>
    `${new Intl.NumberFormat(i18n.language).format(count)}${capped ? '+' : ''}`;
  const rows = (Object.keys(ATTENTION) as SummaryKey[]).flatMap((key) => {
    const spec = ATTENTION[key];
    const figure = summary.data?.data[key];
    const base = links.listPath(spec.type);
    if (!spec.modules.includes(module) || !figure || !base) return [];
    return [{ key, figure, to: `${base}?tab=${spec.tab}` }];
  });
  // A viewer who may see none of the figures, or who may not call the route at all, gets no block. Nor does a module
  // that has no figure (Kho), without waiting for the answer.
  if (
    summary.error ||
    !Object.values(ATTENTION).some((spec) => spec.modules.includes(module))
  )
    return null;
  if (!summary.data)
    return (
      <section
        aria-label={t('catalogList.home.attention')}
        aria-busy='true'
        data-slot='module-home-attention'
        className={cn(CARD, 'gap-2 px-4 pb-3')}
      >
        <Skeleton className='h-9 w-full' />
        <Skeleton className='h-9 w-full' />
      </section>
    );
  if (!rows.length) return null;
  const urgent = rows.filter((row) => row.figure.count > 0);
  return (
    <section
      aria-label={t('catalogList.home.attention')}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('catalogList.home.attention')}
      </h2>
      {urgent.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('catalogList.home.attentionNone')}
        </p>
      ) : (
        <ul className='flex flex-col'>
          {urgent.map(({ key, figure, to }) => (
            <li key={key}>
              <Link
                to={to}
                data-attention={key}
                className='flex min-h-13 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
              >
                <span
                  className={cn(
                    'flex h-9 min-w-10 shrink-0 items-center justify-center rounded-lg px-1.5 text-lg font-bold tabular-nums',
                    TONE_CLASSES[ATTENTION[key].tone].soft,
                  )}
                >
                  {format(figure.count, figure.capped)}
                </span>
                <span className='min-w-0 flex-1'>
                  {t(`catalogList.home.items.${key}`)}
                </span>
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
