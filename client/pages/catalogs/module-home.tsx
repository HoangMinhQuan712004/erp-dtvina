import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Plus } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { buttonVariants } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { useCatalogLinks } from './links.js';
import type { CatalogModuleKey } from './config.js';

/**
 * The shared parts of a module home (docs/design/accounting-ui.md, "Làm lại 4", "Trang chủ phân hệ"): "Cần chú ý", the
 * counts that need a person, each a link to the list already filtered; and "Tạo nhanh", the documents of the module the
 * viewer may create. Both leave out what the viewer may not use: `GET /api/accounting/homeSummary` omits a figure the
 * caller may not view, and a create page the viewer may not open gives no button. A home with neither draws neither block.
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
    }
  >
> = {
  overdueSales: {
    type: 'salesInvoice',
    tab: 'overdue',
    modules: ['accounting', 'sales'],
  },
  draftSales: {
    type: 'salesInvoice',
    tab: 'draft',
    modules: ['accounting', 'sales'],
  },
  unallocatedPayments: {
    type: 'paymentEntry',
    tab: 'unallocated',
    modules: ['accounting', 'sales', 'purchasing'],
  },
  draftVouchers: {
    type: 'journalEntry',
    tab: 'draft',
    modules: ['accounting'],
  },
  purchaseDueSoon: {
    type: 'purchaseInvoice',
    tab: 'unpaid',
    modules: ['accounting', 'purchasing'],
  },
  draftPurchase: {
    type: 'purchaseInvoice',
    tab: 'draft',
    modules: ['accounting', 'purchasing'],
  },
};

/** The documents each module offers to create; the pages the viewer may not open are dropped by the links. */
const QUICK_CREATE: Readonly<Record<CatalogModuleKey, readonly string[]>> = {
  accounting: [
    'salesInvoice',
    'purchaseInvoice',
    'paymentEntry',
    'journalEntry',
  ],
  sales: ['salesInvoice', 'paymentEntry'],
  purchasing: ['purchaseInvoice', 'paymentEntry'],
  stock: [],
};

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
  const summary = useListData<Summary>('accounting/homeSummary', { scopes });
  const format = (count: number, capped: boolean) =>
    `${new Intl.NumberFormat(i18n.language).format(count)}${capped ? '+' : ''}`;
  const rows = (Object.keys(ATTENTION) as SummaryKey[]).flatMap((key) => {
    const spec = ATTENTION[key];
    const figure = summary.data?.data[key];
    const base = links.listPath(spec.type);
    if (!spec.modules.includes(module) || !figure || !base) return [];
    return [{ key, figure, to: `${base}?tab=${spec.tab}` }];
  });
  // A viewer who may see none of the figures, or who may not call the route at all, gets no block.
  if (summary.error) return null;
  if (!summary.data)
    return (
      <section
        aria-label={t('catalogList.home.attention')}
        aria-busy='true'
        data-slot='module-home-attention'
        className='flex min-w-0 flex-col gap-2 px-2'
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
      className='flex min-w-0 flex-col gap-1'
    >
      <h2 className='px-2 text-xs font-medium text-muted-foreground uppercase'>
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
                className='flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
              >
                <span className='min-w-6 shrink-0 text-left font-medium tabular-nums'>
                  {format(figure.count, figure.capped)}
                </span>
                <span className='min-w-0 flex-1 truncate'>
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

export function ModuleQuickActions({
  module,
}: {
  readonly module: CatalogModuleKey;
}): ReactElement | null {
  return <QuickCreate types={QUICK_CREATE[module]} module={module} />;
}

/** A button for each of `types` the viewer may create; none draws nothing. */
export function QuickCreate({
  types,
  module = 'accounting',
}: {
  readonly types: readonly string[];
  readonly module?: CatalogModuleKey;
}): ReactElement | null {
  const { t } = useTranslation();
  const links = useCatalogLinks(module);
  const actions = types.flatMap((type) => {
    const entry = links.creates.find((create) => create.type === type);
    return entry ? [entry] : [];
  });
  if (!actions.length) return null;
  return (
    <nav
      aria-label={t('catalogList.home.quickActions')}
      data-slot='module-home-actions'
      className='grid min-w-0 grid-cols-1 gap-2 min-[30rem]:flex min-[30rem]:flex-wrap'
    >
      {actions.map((action) => (
        <Link
          key={action.type}
          to={action.path}
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'justify-start pointer-coarse:min-h-11 min-[30rem]:justify-center',
          )}
        >
          <Plus aria-hidden />
          {t(action.title)}
        </Link>
      ))}
    </nav>
  );
}
